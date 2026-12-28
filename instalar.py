"""Grava no Flecha o Boost de um domínio. Uso: python3 instalar.py crunchyroll.com [css|ts]"""
import os, sys
from mcp_local import Mcp

site = os.path.basename(sys.argv[1].rstrip('/'))
pasta = os.path.join(os.path.dirname(os.path.abspath(__file__)), site)
flecha = Mcp('flecha')
for ext in sys.argv[2:] or ('css', 'ts'):
    f = os.path.join(pasta, f'{site}.{ext}')
    if os.path.exists(f):
        codigo, chave = open(f).read(), os.path.join(pasta, 'chave')
        # A chave do site, se houver, mora fora do código e entra só na cópia instalada.
        if '__CHAVE__' in codigo: codigo = codigo.replace('__CHAVE__', open(chave).read().strip())
        flecha.chamar('save_boost', name=f'{site}.{ext}', code=codigo)
        print(f'{site}.{ext} ok')
