"""Tira a moldura da janela flutuante da Crunchyroll no Windows, a pedido do Boost. Roda no WSL. Serviço: systemctl --user status boost-crunchyroll"""
import json, pathlib, subprocess, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
aqui = pathlib.Path(__file__).parent
PORTA, SITE = 7461, 'https://www.crunchyroll.com'
processo, uma_vez = None, threading.Lock()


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
        self.send_header('Access-Control-Allow-Origin', SITE)
        self.send_header('Access-Control-Allow-Private-Network', 'true')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(corpo)

    def do_OPTIONS(self): self.responde(204)

    def do_POST(self):
        # Só a Crunchyroll, e só por este endereço (barra site que aponte um domínio para 127.0.0.1).
        if self.headers.get('Host') != f'127.0.0.1:{PORTA}' or self.headers.get('Origin') != SITE: return self.responde(403)
        tamanho = int(self.headers.get('Content-Length') or 0)
        if self.path != '/janela' or not 0 < tamanho < 4096: return self.responde(404)
        try: r = janela(json.loads(self.rfile.read(tamanho)))
        except Exception as e:
            print(self.path, 'falhou:', type(e).__name__, e, flush=True)
            r = {'erro': 'falhou'}
        self.responde(200, json.dumps(r, ensure_ascii=False).encode())

    def log_message(self, *_): pass


if __name__ == '__main__':
    threading.Thread(target=ajudante, daemon=True).start()
    ThreadingHTTPServer(('127.0.0.1', PORTA), Pedido).serve_forever()
