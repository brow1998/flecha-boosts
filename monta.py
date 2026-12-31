"""Gera os arquivos que o Flecha recebe. Uso: python3 monta.py [pasta-da-extensão]

<site>/<site>.ts e .css são a versão pública, a que vai para o Git e que qualquer pessoa pode colar no Flecha.
Com uma pasta de extensão (padrão: ../flecha-boosts-watchfolio, se existir), montado/ recebe a pública mais os
arquivos <site>/*.ts e *.css dela, no mesmo escopo: o Flecha aceita um script e um estilo por site."""
import pathlib, re, shutil, sys
aqui = pathlib.Path(__file__).resolve().parent
extra = pathlib.Path(sys.argv[1]).resolve() if sys.argv[1:] else aqui.parent / 'flecha-boosts-watchfolio'

def forca(css):
    """O Flecha põe o CSS do Boost abaixo do CSS do site; sem !important o reset da Crunchyroll vence."""
    css = re.sub(r'([{;]\s*[\w-]+:[^;{}]+);', r'\1 !important;', re.sub(r'/\*.*?\*/', '', css, flags=re.S))
    css = re.sub(r'(;\s*[\w-]+:[^;{}!]+);', r'\1 !important;', css)
    assert not re.search(r'[\w-]+:[^;{}!]+;', css), 'declaração sem !important'
    return css

def usa_comum(site):
    """Os sites de streaming dividem comum.ts e comum.css; a primeira linha do modelo.ts diz quem usa."""
    modelo = aqui / site / 'modelo.ts'
    return modelo.exists() and 'usa comum' in modelo.read_text().split('\n')[0]

for modelo in sorted(aqui.glob('*/modelo.ts')):
    site = modelo.parent.name
    comum = (lambda ext: (aqui / f'comum.{ext}').read_text()) if usa_comum(site) else (lambda ext: '')
    (aqui / site / f'{site}.css').write_text(forca(comum('css') + (aqui / site / 'estilo.css').read_text()))
    (aqui / site / f'{site}.ts').write_text(comum('ts') + modelo.read_text())

montado = aqui / 'montado'
shutil.rmtree(montado, ignore_errors=True)
if extra.is_dir():
    for site in sorted(p.name for p in extra.iterdir() if p.is_dir() and (aqui / p.name / f'{p.name}.ts').exists()):
        (montado / site).mkdir(parents=True)
        for ext in ('css', 'ts'):
            comum = [extra / f'comum.{ext}'] if usa_comum(site) and (extra / f'comum.{ext}').exists() else []
            partes = [f.read_text() for f in comum + sorted((extra / site).glob(f'*.{ext}')) if not f.name.startswith('.')]
            # O CSS do MyAnimeList é escrito já com o !important que precisa.
            if ext == 'css' and (aqui / site / 'modelo.ts').exists(): partes = [forca(p) for p in partes]
            (montado / site / f'{site}.{ext}').write_text('\n'.join([(aqui / site / f'{site}.{ext}').read_text(), *partes]))
        if (extra / site / 'chave').exists(): (montado / site / 'chave').symlink_to(extra / site / 'chave')
