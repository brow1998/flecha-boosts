# Boosts

CSS e TypeScript que o Flecha aplica por site. Uma pasta por domínio, com os arquivos `<domínio>.css` e `<domínio>.ts`.

## Como usar

No Flecha, abra a página de Boosts (`boost` na barra de comando), crie um Boost de CSS e um de TypeScript para o site e cole em cada um o conteúdo do arquivo de mesmo nome. O script roda na página com a sua conta aberta: leia antes de colar.

- **Crunchyroll:** `crunchyroll.com/crunchyroll.com.css` e `crunchyroll.com/crunchyroll.com.ts`
- **MyAnimeList:** `myanimelist.net/myanimelist.net.css` e `myanimelist.net/myanimelist.net.ts`

## Como editar

Na Crunchyroll, edite `modelo.ts` e `estilo.css`; no MyAnimeList, os arquivos finais. Depois:

```bash
python3 monta.py
python3 instalar.py crunchyroll.com
```

`instalar.py` precisa do Flecha aberto, com a ferramenta `save_boost`, e do servidor MCP `flecha` no `~/.claude.json`. O Flecha pede sua confirmação para cada arquivo.

`monta.py` também soma uma extensão particular, de outra pasta, e põe o resultado em `montado/`, fora do Git. Ela roda no mesmo escopo e se liga por `queue` (a fila do banner), `homeSteps` (o que é conferido na home) e `windowHelper` (o `servidor.py`, que tira a moldura da janela flutuante no Windows).

## crunchyroll.com

O que o Boost faz:

- Home: banner com o que você está vendo e só as suas fileiras; um botão no fim mostra as outras.
- Página da obra: botão com a cena do episódio, temporadas em abas, episódios em lista e recomendados pequenos.
- As temporadas contam em sequência, sem filmes, OVAs e versões repetidas no meio, e os episódios recomeçam em cada uma (`arrange` e `numbering`, em `modelo.ts`). O número do site fica em cinza na lista.
- Todo cartão segue o mesmo desenho. Os de vídeo da home mostram a arte do anime e, com o mouse em cima, a cena e o nome do episódio.
- Nas configurações do player, três opções: pular abertura, encerramento e recap, com os trechos que a própria Crunchyroll marca. Cada trecho pula uma vez; voltando a ele, toca.
- No menu de velocidade, 1.25x a 16x, que o site não oferece. Vale até recarregar a página.
- Player com controles próprios, cartão do próximo episódio, lista de episódios da temporada (cena, sinopse, duração e quantos faltam), tela de pausa e PiP com legenda (`pip.ps1`).

Teste das partes puras (legenda, temporadas):

```bash
node --experimental-transform-types crunchyroll.com/teste.mjs
```

## myanimelist.net

Visual novo, capas em alta e cartão ao passar o mouse.

## Licença

[MIT](LICENSE)
