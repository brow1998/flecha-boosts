# Boosts

CSS e TypeScript que o Flecha aplica por site. Uma pasta por domínio, com os arquivos `<domínio>.css` e `<domínio>.ts`.

```bash
python3 instalar.py crunchyroll.com
```

O Flecha precisa estar aberto e ter a ferramenta `save_boost`, e o servidor MCP `flecha` precisa estar no `~/.claude.json`. As abas do site recarregam ao instalar, e o Flecha pode pedir sua confirmação para cada arquivo.

## crunchyroll.com

Edite `modelo.ts` e `estilo.css`, rode `python3 crunchyroll.com/monta.py` e instale.

Capas e "quero ver" do Watchfolio se atualizam sozinhos, sem regravar o Boost: a página pede os dados a `https://usewatchfolio.com/api/boost/crunchyroll` ao abrir e a cada 5 minutos. A chave limitada fica em `crunchyroll.com/chave`, fora do código, e o `instalar.py` a coloca na cópia instalada; para revogar, `/admin/mcp`. Essa rota é particular: sem uma chave, crie o arquivo com qualquer texto e o resto do Boost funciona sem o Watchfolio. Se o Watchfolio não responder, vale a última cópia guardada no navegador. O `servidor.py` (serviço do usuário em `127.0.0.1:7461`) agora só serve à janela flutuante (`/janela`).

```bash
systemctl --user status boost-crunchyroll
```

O que o Boost faz, além da faixa do Watchfolio na home:

- Página da obra: botão com a cena do episódio, temporadas em abas, episódios em lista e recomendados pequenos.
- As temporadas contam em sequência, sem filmes, OVAs e versões repetidas no meio, e os episódios recomeçam em cada uma (`arrange` e `numbering`, em `modelo.ts`). O número do site fica em cinza na lista.
- O botão de watchlist do site também põe e tira do "quero ver" do Watchfolio.
- Todo cartão segue o mesmo desenho. Os de vídeo da home mostram a arte do anime e, com o mouse em cima, a cena e o nome do episódio.
- Nas configurações do player, três opções: pular abertura, encerramento e recap, com os trechos que a própria Crunchyroll marca. Cada trecho pula uma vez; voltando a ele, toca.
- No menu de velocidade, 1.25x a 16x, que o site não oferece. Vale até recarregar a página.
- Player com controles próprios, cartão do próximo episódio, lista de episódios da temporada (cena, sinopse, duração e quantos faltam), tela de pausa e PiP com legenda (`pip.ps1`).

Ao testar o botão, lembre que o clique grava de verdade: trocar `window.fetch` não bloqueia, porque o script usa o original.

Teste das partes puras (legenda, temporadas, casamento de título):

```bash
node --experimental-transform-types crunchyroll.com/teste.mjs
```

## myanimelist.net

Edite os arquivos finais direto.
