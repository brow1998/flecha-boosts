"""Entrega capas e "quero ver" do Watchfolio à Crunchyroll e põe títulos lá, a pedido dela e do MyAnimeList. Serviço: systemctl --user status boost-crunchyroll"""
import json, pathlib, re, subprocess, sys, threading, time, unicodedata, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
aqui = pathlib.Path(__file__).parent
sys.path.insert(0, str(aqui.parent))
from mcp_local import Mcp

PORTA, SITE, VALE = 7461, 'https://www.crunchyroll.com', 120
MAL = 'https://myanimelist.net'
SITES = (SITE, MAL)
ARQUIVO = aqui / 'watchfolio.json'
# Pares que o botão descobriu; os conferidos à mão ficam em pares.txt e valem mais.
AUTO = aqui / 'pares-auto.json'
LINHA = re.compile(r'(.+) \((\d{4})\) · serie/anime · (\w+) · .*?\bid (\d+)(?: · capa https://image\.tmdb\.org/t/p/\w+/([\w-]+\.\w+))?')
lido = 0.0


def ler(texto):
    achados = (LINHA.match(l.strip()) for l in texto.splitlines())
    return {m[4]: {'titulo': m[1], 'ano': int(m[2]), 'status': m[3], 'capa': m[5]} for m in achados if m}


def dados(animes, pares):
    r = {'ver': [], 'capas': {}, 'novos': []}
    for id, s in animes.items():
        cr, quer = pares.get(id), s['status'] == 'quero_ver'
        if cr is None:
            r['novos'].append({'title': s['titulo'], 'year': s['ano'], 'poster': s['capa'], 'want': quer})
        elif cr != '-':
            if quer: r['ver'].append(cr)
            if s['capa']: r['capas'][cr] = s['capa']
    r['ver'].sort()
    r['capas'] = dict(sorted(r['capas'].items()))
    r['novos'].sort(key=lambda n: n['title'])
    return r


def atualiza():
    global lido
    if time.monotonic() - lido < VALE and lido: return
    lido = time.monotonic()
    try:
        animes = ler(Mcp('watchfolio').chamar('biblioteca', anime='so', tipo='serie', limite=500))
        antes = len(json.loads(ARQUIVO.read_text())) if ARQUIVO.exists() else 0
        # Resposta cortada ou formato novo não pode apagar as capas que já funcionam.
        if not animes or len(animes) < antes / 2: raise ValueError(f'{len(animes)} animes, antes eram {antes}')
        ARQUIVO.write_text(json.dumps(animes, ensure_ascii=False, indent=0))
    except Exception as e:
        print('Watchfolio falhou, fico com a última cópia:', type(e).__name__, e, flush=True)


# Tabela pública que liga o id do MAL ao do TMDB. O que ela não traz fica em mal-auto.json, gravado pelo botão.
TABELA = 'https://raw.githubusercontent.com/Fribb/anime-lists/master/anime-list-full.json'
MAL_IDS, MAL_AUTO = aqui / 'mal-ids.json', aqui / 'mal-auto.json'
MAL_LINHA = re.compile(r'(.+) \(\d{4}\) · (serie|filme)/anime · (\w+) · .*?\bid (\d+)')
mal_trava, mal_quando, mal_copia = threading.Lock(), 0.0, None


def liga(tabela):
    r = {}
    for x in tabela:
        t = x.get('themoviedb_id')
        # Temporada 0 são os especiais: marcar ou adicionar por eles mexeria na série inteira.
        if not x.get('mal_id') or not isinstance(t, dict) or (x.get('season') or {}).get('tmdb') == 0: continue
        tipo, id = next(iter(t.items()))
        ids = id if isinstance(id, list) else [id]
        if len(ids) == 1: r[str(x['mal_id'])] = ['serie' if tipo == 'tv' else 'filme', int(ids[0]), x.get('anime-planet_id') or '']
    return r


def mal_ids():
    if not MAL_IDS.exists() or time.time() - MAL_IDS.stat().st_mtime > 7 * 86400:
        try:
            novo = liga(json.loads(urllib.request.urlopen(TABELA, timeout=60).read()))
            if len(novo) < 5000: raise ValueError(f'só {len(novo)} pares')
            MAL_IDS.write_text(json.dumps(novo))
        except Exception as e:
            print('Tabela do MAL falhou, fico com a última cópia:', type(e).__name__, e, flush=True)
    return {**(json.loads(MAL_IDS.read_text()) if MAL_IDS.exists() else {}), **(json.loads(MAL_AUTO.read_text()) if MAL_AUTO.exists() else {})}


def cruza(ids, texto):
    """Da biblioteca: páginas do MAL e, para as que a tabela ainda não traz, nomes de série."""
    tem = {(m[2], int(m[4])): (m[1], m[3]) for l in texto.splitlines() if (m := MAL_LINHA.match(l.strip()))}
    paginas, nomes = {}, {}
    for (tipo, id), (titulo, status) in tem.items():
        if tipo == 'serie': nomes.setdefault(limpo(titulo), {})[id] = status
    for mal, (tipo, id, *slug) in ids.items():
        if (tipo, id) not in tem: continue
        paginas[mal] = {'tipo': tipo, 'id': id, 'status': tem[tipo, id][1]}
        if tipo == 'serie' and slug and slug[0]: nomes.setdefault(limpo(slug[0]), {})[id] = tem[tipo, id][1]
    return paginas, {n: {'tipo': 'serie', 'id': id, 'status': st} for n, s in nomes.items() if n and len(s) == 1 for id, st in s.items()}


def marca(pedidas, ids, paginas, nomes):
    r = {}
    for mal, titulos in pedidas.items():
        if mal in paginas: r[mal] = paginas[mal]
        elif mal not in ids:
            # Só continuação: o nome sem a temporada é o da série. Título novo de nome igual pode ser outra obra.
            base = [b for t in titulos if t and (b := TEMPORADA.sub('', t)) and b != t]
            achou = next((nomes[limpo(b)] for b in base if limpo(b) in nomes), None)
            if achou: r[mal] = achou
    return r


def na_biblioteca(pedidas):
    global mal_quando, mal_copia
    with mal_trava:
        if mal_copia is None or time.monotonic() - mal_quando > VALE:
            w = Mcp('watchfolio')
            # shortcut: o Watchfolio devolve até 500 por tipo; paginar se a biblioteca passar disso.
            ids = mal_ids()
            mal_copia = ids, *cruza(ids, '\n'.join(w.chamar('biblioteca', anime='so', tipo=t, limite=500) for t in ('serie', 'filme')))
            mal_quando = time.monotonic()
        return marca(pedidas, *mal_copia)


def pares():
    auto = json.loads(AUTO.read_text()) if AUTO.exists() else {}
    return auto | dict(re.findall(r'^(\d+) (G[0-9A-Z]+|-) ', (aqui / 'pares.txt').read_text(), re.M))


ACHADO = re.compile(r'(.+) \((\d{4})\) · (serie|filme)\S* · id (\d+)(?: · orig\. (.*?))?(?: · |$)')
TEMPORADA = re.compile(r'\s*[:\-]?\s*(?:(?:the )?(?:final|\d+(?:st|nd|rd|th)) season|season \d+|part \d+|cour \d+|[IVX]{2,})\b.*$', re.I)
limpo = lambda t: re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', t or '').lower())


def escolhe(texto, nomes, ano, tipo):
    """O título certo entre os da busca, ou None se restar dúvida: errar aqui põe outra obra na lista."""
    todos = [m for l in texto.splitlines() if (m := ACHADO.match(l.strip())) and m[3] == tipo]
    iguais = [m for m in todos if {limpo(m[1]), limpo(m[5])} & {limpo(n) for n in nomes}]
    perto = [m for m in todos if ano and abs(int(m[2]) - ano) <= 1]
    for lista in ([m for m in iguais if m in perto], perto, [] if ano else iguais, [] if ano else todos):
        if len({m[4] for m in lista}) == 1: return lista[0]


def quero_ver(p):
    tipo = 'filme' if p.get('tipo') == 'filme' else 'serie'
    cr = p['cr'] if re.fullmatch(r'G[0-9A-Z]+', str(p.get('cr', ''))) else None
    id = int(p['id']) if p.get('id') else next((int(t) for t, c in pares().items() if cr and c == cr), None)
    mal = str(p['mal']) if re.fullmatch(r'\d{1,7}', str(p.get('mal', ''))) else None
    par = mal_ids().get(mal) if mal and not id else None
    if par: tipo, id = par[:2]
    w = Mcp('watchfolio')
    if not id:
        nomes = [str(n)[:100] for n in p['nomes'] if n and len(str(n)) > 1][:4]
        # Cada temporada é uma página no MAL, mas uma série só no TMDB, com o ano da primeira.
        base = [TEMPORADA.sub('', n) or n for n in nomes]
        ano = None if base != nomes else int(p.get('ano') or 0) or None
        achou = next((m for n in dict.fromkeys(base) if (m := escolhe(w.chamar('buscar', consulta=n, limite=15), base, ano, tipo))), None)
        if not achou: return {'erro': 'nao_achei'}
        id = int(achou[4])
        if mal: MAL_AUTO.write_text(json.dumps({**(json.loads(MAL_AUTO.read_text()) if MAL_AUTO.exists() else {}), mal: [tipo, id]}))
    valor = p.get('valor') is not False
    texto = w.chamar('quero_ver', tipo=tipo, id=id, valor=valor).strip()
    if cr and str(id) not in dict(re.findall(r'^(\d+) (\S+) ', (aqui / 'pares.txt').read_text(), re.M)):
        auto = json.loads(AUTO.read_text()) if AUTO.exists() else {}
        if valor: auto[str(id)] = cr
        else: auto.pop(str(id), None)
        AUTO.write_text(json.dumps(auto))
    global lido, mal_copia
    lido, mal_copia = 0.0, None
    return {'id': id, 'texto': texto, 'quer': valor and not texto.startswith('não mexi')}


processo, uma_vez, salva = None, threading.Lock(), threading.Lock()


def ajudante():
    global processo
    if processo is None or processo.poll() is not None:
        caminho = subprocess.run(['wslpath', '-w', str(aqui / 'pip.ps1')], capture_output=True, text=True, check=True).stdout.strip()
        processo = subprocess.Popen(['/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', caminho],
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    return processo


def janela(p):
    acao = p.get('acao')
    if acao not in ('limpa', 'arrasta', 'estica'): return {'erro': 'acao'}
    with uma_vez:
        a = ajudante()
        a.stdin.write(f"limpa {int(p['l'])} {int(p['a'])}\n" if acao == 'limpa' else acao + '\n')
        a.stdin.flush()
        return {'texto': a.stdout.readline().strip()}


class Pedido(BaseHTTPRequestHandler):
    def responde(self, codigo, corpo=b''):
        self.send_response(codigo)
        origem = self.headers.get('Origin')
        self.send_header('Access-Control-Allow-Origin', origem if origem in SITES else SITE)
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(corpo)

    def do_OPTIONS(self): self.responde(204)

    # Só os sites daqui, e só por este endereço (barra site que aponte um domínio para 127.0.0.1).
    def pode(self, sites): return self.headers.get('Host') == f'127.0.0.1:{PORTA}' and self.headers.get('Origin') in sites

    def do_POST(self):
        if not self.pode((MAL,) if self.path == '/myanimelist' else SITES): return self.responde(403)
        tamanho = int(self.headers.get('Content-Length') or 0)
        if self.path == '/myanimelist':
            if not 0 < tamanho < 200_000: return self.responde(404)
            try: r = na_biblioteca(json.loads(self.rfile.read(tamanho)))
            except Exception as e:
                print('biblioteca para o MAL falhou:', type(e).__name__, e, flush=True)
                return self.responde(503)
            return self.responde(200, json.dumps(r).encode())
        rota = {'/quero-ver': quero_ver, '/janela': janela}.get(self.path)
        if not rota or not 0 < tamanho < 4096: return self.responde(404)
        try:
            pedido = json.loads(self.rfile.read(tamanho))
            if rota is janela: r = janela(pedido)
            else:
                with salva: r = quero_ver(pedido)
        except Exception as e:
            print(self.path, 'falhou:', type(e).__name__, e, flush=True)
            r = {'erro': 'sem_permissao' if 'sem permissão' in str(e) else 'falhou'}
        self.responde(200, json.dumps(r, ensure_ascii=False).encode())

    def do_GET(self):
        if not self.pode((SITE,)): return self.responde(403)
        if self.path != '/crunchyroll.json': return self.responde(404)
        atualiza()
        if not ARQUIVO.exists(): return self.responde(503)
        self.responde(200, json.dumps(dados(json.loads(ARQUIVO.read_text()), pares()), ensure_ascii=False).encode())

    def log_message(self, *_): pass


a = ler('2\nA (2013) · serie/anime · quero_ver · 0/9 eps · id 1 · capa https://image.tmdb.org/t/p/w342/a.jpg\nB (2020) · filme · vistos · id 2\nC (2021) · serie/anime · watching · 1/2 eps · id 3')
assert dados(a, {'1': 'GX'}) == {'ver': ['GX'], 'capas': {'GX': 'a.jpg'}, 'novos': [{'title': 'C', 'year': 2021, 'poster': None, 'want': False}]}

b = 'Frieren e a Jornada (2023) · serie/anime · id 9 · orig. 葬送 · tmdb 8.8 · Após\nJJK (2020) · serie/anime · id 5 · orig. 呪術 · tmdb 8 · x\nJJK 0 (2021) · filme/anime · id 6 · orig. 劇 · x\nJJK (1990) · serie · id 7 · orig. y · x'
assert [(m := escolhe(b, *q)) and m[4] for q in ((['Frieren'], 2023, 'serie'), (['JJK'], 2020, 'serie'), (['JJK'], None, 'serie'), (['Zero'], 2021, 'filme'), (['Outro'], 2010, 'serie'))] == ['9', '5', None, '6', None]
assert [TEMPORADA.sub('', n) for n in ('Frieren 2nd Season', 'JJK Season 3: Culling', 'Overlord IV', 'Attack on Titan Final Season', 'Mob Psycho 100', 'X')] == ['Frieren', 'JJK', 'Overlord', 'Attack on Titan', 'Mob Psycho 100', 'X']

t = liga([{'mal_id': 1, 'themoviedb_id': {'tv': 9}}, {'mal_id': 2, 'themoviedb_id': {'movie': [9]}}, {'mal_id': 3, 'themoviedb_id': {'tv': 9}, 'season': {'tmdb': 0}}, {'mal_id': 4}, {'mal_id': 5, 'themoviedb_id': {'movie': [7, 8]}}])
assert t == {'1': ['serie', 9, ''], '2': ['filme', 9, '']}
t['8'] = ['serie', 9, 'a-b']
c = cruza(t, 'Á (2013) · serie/anime · quero_ver · 0/9 eps · id 9 · capa x\nB (2020) · filme/anime · vistos · id 9')
assert c[0]['1'] == {'tipo': 'serie', 'id': 9, 'status': 'quero_ver'} and c[0]['2']['status'] == 'vistos'
assert list(marca({'1': [], '50': ['A-B 2nd Season'], '51': ['A B'], '52': ['B Season 2'], '4': ['Z']}, t, *c)) == ['1', '50']

if __name__ == '__main__':
    threading.Thread(target=ajudante, daemon=True).start()
    ThreadingHTTPServer(('127.0.0.1', PORTA), Pedido).serve_forever()
