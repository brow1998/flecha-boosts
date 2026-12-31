"""Grava no Flecha o Boost de um domínio: o de montado/, se houver, ou o público. Uso: python3 instalar.py crunchyroll.com [css|ts]"""
import os, sys
from mcp_local import Mcp

site = os.path.basename(sys.argv[1].rstrip('/'))
raiz = os.path.dirname(os.path.abspath(__file__))
pasta = next(p for p in (os.path.join(raiz, 'montado', site), os.path.join(raiz, site)) if os.path.isdir(p))
flecha = Mcp('flecha')
for ext in sys.argv[2:] or ('css', 'ts'):
    f = os.path.join(pasta, f'{site}.{ext}')
    if os.path.exists(f):
        codigo, chave = open(f).read(), os.path.join(pasta, 'chave')
        # A chave do site, se houver, mora fora do código e entra só na cópia instalada.
        if '__CHAVE__' in codigo: codigo = codigo.replace('__CHAVE__', open(chave).read().strip())
        flecha.chamar('save_boost', name=f'{site}.{ext}', code=codigo)
        print(f'{site}.{ext} ok')
