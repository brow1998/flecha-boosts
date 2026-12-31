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

cr = aqui / 'crunchyroll.com'
(cr / 'crunchyroll.com.css').write_text(forca((cr / 'estilo.css').read_text()))
(cr / 'crunchyroll.com.ts').write_text((cr / 'modelo.ts').read_text())

montado = aqui / 'montado'
shutil.rmtree(montado, ignore_errors=True)
if extra.is_dir():
    for site in ('crunchyroll.com', 'myanimelist.net'):
        (montado / site).mkdir(parents=True)
        for ext in ('css', 'ts'):
            partes = [f.read_text() for f in sorted((extra / site).glob(f'*.{ext}')) if not f.name.startswith('.')]
            if ext == 'css' and site == 'crunchyroll.com': partes = [forca(p) for p in partes]
            (montado / site / f'{site}.{ext}').write_text('\n'.join([(aqui / site / f'{site}.{ext}').read_text(), *partes]))
        if (extra / site / 'chave').exists(): (montado / site / 'chave').symlink_to(extra / site / 'chave')
