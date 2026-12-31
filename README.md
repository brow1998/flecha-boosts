# Boosts

CSS e TypeScript que o Flecha aplica por site. Uma pasta por domínio, com os arquivos `<domínio>.css` e `<domínio>.ts`.

## Como usar

No Flecha, abra a página de Boosts (`boost` na barra de comando), crie um Boost de CSS e um de TypeScript para o site e cole em cada um o conteúdo do arquivo de mesmo nome. O script roda na página com a sua conta aberta: leia antes de colar.

- **Crunchyroll:** `crunchyroll.com/crunchyroll.com.css` e `crunchyroll.com/crunchyroll.com.ts`
- **Disney+:** `disneyplus.com/disneyplus.com.css` e `disneyplus.com/disneyplus.com.ts`
- **Prime Video:** `primevideo.com/primevideo.com.css` e `primevideo.com/primevideo.com.ts`
- **HBO Max:** `hbomax.com/hbomax.com.css` e `hbomax.com/hbomax.com.ts`
- **MyAnimeList:** `myanimelist.net/myanimelist.net.css` e `myanimelist.net/myanimelist.net.ts`

## Como editar

Edite `modelo.ts` e `estilo.css` na pasta do site, e `comum.ts` e `comum.css` para o que os sites de streaming dividem; no MyAnimeList, os arquivos finais. Depois:

```bash
python3 monta.py
python3 instalar.py crunchyroll.com
```

`instalar.py` precisa do Flecha aberto, com a ferramenta `save_boost`, e do servidor MCP `flecha` no `~/.claude.json`. O Flecha pede sua confirmação para cada arquivo.

`monta.py` também soma uma extensão particular, de outra pasta, e põe o resultado em `montado/`, fora do Git. Ela roda no mesmo escopo e se liga por `homeSteps` (o que é conferido na home) e, na Crunchyroll, por `queue` (a fila do banner) e `windowHelper` (o `servidor.py`, que tira a moldura da janela flutuante no Windows).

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

## disneyplus.com

O desenho está em `docs/superpowers/specs/2026-12-30-disneyplus-boost-design.md`.

- Home: destaque, Continue Assistindo e Minha Lista; o resto atrás de um botão. As duas fileiras são achadas pelos ids que a API do site informa, guardados por um dia em `dp-fileiras`.
- Série: botão de continuar com a cena, temporadas em abas e episódios em lista.
- Capas em 480 px, sem desfoque nem `will-change`, e fileiras fora da tela sem desenho.
- Player: barra única, lista de episódios, tela de pausa e, no menu de configurações, velocidade de 1x a 16x e pular abertura, recap e encerramento (desligados até você marcar).
- O acesso à API vem das chamadas do próprio site: o que fica no `localStorage` vence em 4 horas.
- Os controles do player moram em shadow DOM: o estilo deles fica em `PLAYER_CSS`, no `modelo.ts`, e não no `estilo.css`.

Testar o player grava progresso de verdade na conta.

```bash
node --experimental-transform-types disneyplus.com/teste.mjs
```

## primevideo.com

A primeira linha do `modelo.ts` pede os arquivos comuns da raiz (`comum.ts` e `comum.css`), que o `monta.py` junta.

- Todo título leva uma frase embaixo da capa: azul "Incluso no Prime", roxo "Sua assinatura X" (canal que você já paga) e âmbar "Não incluso", com o motivo (assinatura à parte, aluguel ou compra).
- Home: destaque, Continuar assistindo, Minha lista e todas as do site, que ele busca aos poucos conforme a rolagem.
- O cartão grande com trailer, que abria ao passar o mouse, não abre mais: os eventos do mouse param antes de chegar ao site.
- Player: a barra comum, mais um botão de X-Ray, que abre por cima do vídeo sem encolher o player.

```bash
node --experimental-transform-types primevideo.com/teste.mjs
```

## hbomax.com

Usa os arquivos comuns da raiz.

- Home: destaque, Continue assistindo, Minha lista e todas as do site.
- A lista de episódios sai da API do site. Os cabeçalhos de acesso são os da própria página, ficam só na memória e só voltam para `api.hbomax.com`.

```bash
node --experimental-transform-types hbomax.com/teste.mjs
```

## A barra dos players

Os botões ficam nos mesmos lugares em todos os sites, a cada 60 px e a 52 px do pé da tela. Da esquerda: play, voltar 10 s, avançar 10 s, som. Da direita: tela cheia, ajustes, PiP (velocidade, na Crunchyroll), áudio e legendas, episódios, próximo episódio. Botão que falta deixa o lugar vazio, para não empurrar os outros. Um site novo usa `playerKit`, do `comum.ts`; o Disney+ e a Crunchyroll posicionam os botões do próprio site.

## myanimelist.net

Visual novo, capas em alta e cartão ao passar o mouse.

## Licença

[MIT](LICENSE)
