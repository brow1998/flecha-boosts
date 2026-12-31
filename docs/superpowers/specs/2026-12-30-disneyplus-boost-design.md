# Boost do Disney+

**Por quê:** levar ao Disney+ o mesmo ganho de visual e de leveza que o boost deu à Crunchyroll.

## Caminhos considerados

- **Só CSS:** não cria abas, botão nem lista no player. Descartado.
- **Código comum aos dois sites:** as páginas são diferentes demais. Descartado.
- **Pasta `disneyplus.com/` com `modelo.ts` e `estilo.css`, como a Crunchyroll:** escolhido.

## O que faz

- **Home:** destaque, Continue Assistindo e Minha Lista. O resto fica atrás de "Mostrar todas as fileiras". As fileiras chegam como esqueleto sem nome, então são achadas pelo `data-set-id`, que a API do site informa; o último resultado fica guardado.
- **Topo e cartões:** topo transparente que escurece ao rolar; um só movimento nos cartões.
- **Leveza:** sem `will-change` nem desfoque, fileira fora da tela não é desenhada, capas pedidas em 480 px em vez de 800.
- **Série:** botão de continuar com a cena, temporadas em abas, episódios em lista.
- **Player:** os controles moram em shadow DOM, onde o CSS da página não chega. O script põe uma folha de estilo em cada raiz, na criação. Barra única, ícones da Crunchyroll, velocidade até 16x, pular abertura, recap e encerramento (marcadores da própria Disney), lista de episódios e tela de pausa.

## Fora

- PiP com legenda: depende do ajudante do Windows feito para a Crunchyroll.
- Renumerar temporadas: o Disney+ já numera em sequência.
- Destaque da home refeito com a sua lista: fica o do site.
