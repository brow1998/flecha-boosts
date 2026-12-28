"""Gera os arquivos que o Flecha recebe: modelo.ts e estilo.css. Uso: python3 monta.py"""
import pathlib, re
aqui = pathlib.Path(__file__).parent
# O Flecha põe o CSS do Boost abaixo do CSS do site; sem !important o reset da Crunchyroll vence.
css = re.sub(r'([{;]\s*[\w-]+:[^;{}]+);', r'\1 !important;', re.sub(r'/\*.*?\*/', '', (aqui / 'estilo.css').read_text(), flags=re.S))
css = re.sub(r'(;\s*[\w-]+:[^;{}!]+);', r'\1 !important;', css)
assert not re.search(r'[\w-]+:[^;{}!]+;', css), 'declaração sem !important'
(aqui / 'crunchyroll.com.css').write_text(css)
(aqui / 'crunchyroll.com.ts').write_text((aqui / 'modelo.ts').read_text())
