"""Fala com os servidores MCP que o Claude Code já usa (~/.claude.json)."""
import json, os, subprocess, urllib.request

class Mcp:
    def __init__(self, nome):
        c = json.load(open(os.path.expanduser('~/.claude.json')))['mcpServers'][nome]
        self.url = c['url']
        extra = json.loads(subprocess.run(c['headersHelper'], shell=True, check=True, capture_output=True, text=True).stdout) if c.get('headersHelper') else {}
        self.h = {**c.get('headers', {}), **extra, 'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'User-Agent': 'boosts'}
        self._rpc('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'boosts', 'version': '1'}})
        self._rpc('notifications/initialized', id=None)

    def _rpc(self, metodo, params=None, id=1):
        corpo = {'jsonrpc': '2.0', 'method': metodo, 'params': params or {}}
        if id: corpo['id'] = id
        r = urllib.request.urlopen(urllib.request.Request(self.url, json.dumps(corpo).encode(), self.h), timeout=200)
        if r.headers.get('mcp-session-id'): self.h['mcp-session-id'] = r.headers['mcp-session-id']
        t = r.read().decode()
        dados = [l[5:] for l in t.splitlines() if l.startswith('data:')]
        return json.loads(dados[-1] if dados else t) if t.strip() else None

    def chamar(self, ferramenta, **args):
        r = self._rpc('tools/call', {'name': ferramenta, 'arguments': args})
        if 'error' in r: raise RuntimeError(r['error'])
        r = r['result']
        texto = '\n'.join(c.get('text', '') for c in r['content'])
        if r.get('isError'): raise RuntimeError(texto)
        return texto
