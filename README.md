# Cofre 317

Aplicativo (PWA) do desafio dos **317 depósitos**: quadradinhos de **R$ 0,10**,
subindo **R$ 0,40** por vez, até **R$ 126,50** — total de **R$ 20.066,10**,
pintando na ordem que a pessoa quiser. Funciona no celular e no computador,
offline depois da primeira visita, e os dados ficam **só no aparelho** do usuário.

Marca própria (verde profundo + dourado), produto para o público final —
não usa a marca PrevTech.

> **Importante para a venda:** o Cofre 317 é um *controle* de depósitos.
> O dinheiro não fica no aplicativo: a pessoa guarda onde preferir
> (caixinha do banco, CDB, poupança, conta, dinheiro vivo) e pinta o
> quadradinho aqui. Não é investimento e não promete rendimento.
> Esse aviso está na tela de ativação e nos Ajustes.

## Preço e licença (decidido em 26/12/2026)

- **R$ 39 no Pix direto** e **R$ 54,90 no Mercado Livre** Premium (preço do anúncio,
  não fica escrito dentro do aplicativo).
- Ativação por código **COFR-XXXX-XXXX-XXXX**, validado no servidor de
  licenças existente (`https://prevtech-license-server.onrender.com`),
  mesmo fluxo `activate`/`validate` dos outros produtos, com
  `product: "cofre-317"`.
- Acesso pelo prazo do código vendido (padrão comercial: **36 meses em até
  2 aparelhos**); dentro do app o texto mostra a validade real do código.
- Sem código de demonstração embutido.

Publicado em https://domingos-neto.github.io/cofre-317/ (repositório
`Domingos-Neto/cofre-317`), produto registrado no servidor de licenças e
testado em produção pelo Domingos em 26/12/2026.

## O que o aplicativo faz

- **Início:** total guardado, falta, percentual, X de 317, barra de progresso,
  data alvo, quanto guardar por dia/semana/mês, instalar, gráficos SVG de
  evolução acumulada e depósitos por mês, projeção pelo ritmo dos últimos
  30 dias (sem base suficiente, ele diz isso em vez de inventar número).
- **Ritmo de economia (v1.1.0):** a pessoa escolhe guardar **diário, semanal
  ou mensal** (Ajustes ou no próprio painel; padrão diário). O painel mostra
  a meta do período atual (já guardou ou ainda falta), o próximo depósito
  previsto, a sequência contada em dias/semanas/meses, quantos depósitos por
  período faltam para bater a data alvo e a estimativa de término pelo ritmo
  escolhido (1 quadradinho por período; no mensal ele sugere pintar mais de
  um por mês). O botão vira "Guardar hoje / esta semana / este mês" e o
  lembrete local respeita o período. Trocar o ritmo não altera depósitos.
- **Tabela:** 317 quadradinhos tocáveis (4–5 colunas no celular, 10 em telas
  maiores, densidade alternável), confirmação com data, onde guardou
  (Caixinha/CDB/Poupança/Conta/Dinheiro vivo/Outro) e observação; modo rápido
  com desfazer; tocar em concluído mostra detalhes, edita ou desmarca;
  busca por valor (vírgula ou ponto), filtros todos/pendentes/concluídos e
  por faixa de valor, legenda das faixas e contador de resultados.
- **Selecionar vários (v1.2.0):** modo de seleção na Tabela para marcar ou
  desmarcar muitos quadradinhos de uma vez, com contador e soma ao vivo,
  "Selecionar visíveis" respeitando busca/filtros, guardar em lote com uma
  confirmação só (data, conta principal pré-escolhida, lugar e observação
  para todos) e desmarcar em lote com confirmação — os dois com desfazer.
  Seleção mista mostra as duas ações com suas contagens.
- **Guardar hoje:** informa o valor disponível e recebe sugestão de 1 a 6
  quadradinhos pendentes sem ultrapassar, o mais perto possível (soma exata
  quando existe), nas estratégias Livre, Menores primeiro, Maiores primeiro,
  Equilibrada e Aleatória; mostra total e sobra e pinta todos de uma vez.
- **Desafios personalizados:** vários desafios, criar com prévia (maior
  depósito, média, total), editar, arquivar, excluir, alternar e reiniciar —
  sempre com confirmação onde apaga dados. O desafio 317 já vem pronto.
- **Cores do desafio (v1.2.0):** paleta com 14 cores + cor personalizada
  (seletor e código hex) com prévia ao vivo na criação e na edição. A cor
  vale nos quadradinhos pintados, no painel/progresso, nos destaques e no
  botão principal daquele desafio, com texto claro ou escuro conforme o
  contraste. Layout renovado (hero com gradiente, cards com profundidade,
  navegação com estado ativo, tema escuro coerente) mantendo verde/dourado.
- **Minhas contas (v1.1.0):** cadastro opcional das contas onde o dinheiro
  fica (apelido, banco, tipo, últimos 4 dígitos no máximo e observação),
  com conta principal pré-escolhida ao guardar. É só um lembrete: o app não
  acessa banco nem movimenta dinheiro, e avisa para nunca cadastrar número
  completo, senha ou chave. Cada conta mostra total guardado e quantidade
  de depósitos; excluir a conta não apaga depósitos — eles mantêm o nome
  dela no histórico como registro.
- **Histórico:** mais recente primeiro, filtro por mês, local e conta, total
  do período, editar/excluir refletindo em tabela, totais e gráficos.
- **Conquistas:** primeiro depósito, 10 quadradinhos, 25/50/75/100%
  (respeita `prefers-reduced-motion`), tela de conclusão com total, tempo,
  média/dia, compartilhar/arquivar/começar outro.
- **Compartilhar/imprimir:** imagem PNG do progresso (canvas) via Web Share
  API ou download; tabela imprimível A4 com valores e espaço para marcar.
- **Ajustes:** ritmo de economia, minhas contas, tema claro/escuro/automático,
  lembrete local, backup JSON exportar/importar com validação e confirmação
  (inclui ritmo e contas; backup antigo importa com padrões), apagar tudo com
  confirmação reforçada (digitar APAGAR), instalar, versão e privacidade.

- **Padrão compacto (v1.3.0, teste de 28/12/2026):** botões/chips/cores/nav
  ~40–44px, toast pequeno no topo, diálogos com título fixo e rolagem
  interna, filtros da Tabela compactos com chips em rolagem horizontal,
  data curta (28/12) no quadradinho, prévia de edição com o progresso real
  (exemplo rotulado na criação), máscara de dinheiro, importação de backup
  com botão de arquivo claro e confirmação detalhada, e faixa de licença
  no topo com validade e avisos a 30/7 dias (padrão Farmácia).
- **Textos organizados (v1.3.2, 28/12/2026):** “Seu ritmo de economia”
  em blocos rotulados (meta do período, plano até a data alvo/1 ano,
  ritmo escolhido e previsão pelo ritmo real), métricas compactas de
  mesma altura com sequência curta, conquistas em grade de 2 colunas
  (conquistada/bloqueada) e explicações do app em subtítulos, listas e
  linhas rótulo/valor — mesmo conteúdo, sem parágrafos longos repetidos.
- **Correções do reteste (v1.3.3, 28/12/2026):** data da licença
  consistente na faixa e em Ajustes (America/Fortaleza, mesma fonte),
  conquistas em grade uniforme com selo conquistada, blocos de ritmo
  sem altura vazia, projeção explicando depósitos no mesmo dia,
  chips/legenda da Tabela e ações de desafio com rolagem interna
  indicada, botão de importar backup cabendo na tela e último campo
  do diálogo acima do rodapé.
- **Contraste e overflow (v1.3.4, 28/12/2026):** fundo suave do desafio
  sensível ao tema (escuro nunca recebe fundo claro com texto claro —
  cartão “Meta da semana” ilegível corrigido) e cor de destaque de texto
  com contraste ≥ 4,5 nos dois temas para qualquer cor; conquistas em
  grade uniforme de 2 colunas, filtros da Tabela em grade contida com
  “Modo rápido” inteiro na segunda linha, legenda compacta em grade,
  ações de desafio/conta em grade 2×2 sem rolagem, Compartilhar e
  backup empilhados no mobile, importar por botão próprio (sem campo
  de arquivo nativo cortado) e selects com seta própria, espaço
  reservado e reticências reais.
- **Ajuste fino (v1.3.5, 28/12/2026):** selects do Histórico com
  opções curtas cabendo inteiras (“Todos” no mês, “Todos os lugares”
  na coluna larga, Conta em largura total mostrando apelido + final,
  ex. “TESTE · final 0000”), nome do desafio curto no seletor,
  legenda da Tabela compacta (“R$ 0,10–25,40”) e blocos de ritmo
  só com a altura do conteúdo.
- **Contraste do cartão principal (v1.3.6, 28/12/2026):** título,
  valor, percentual e subtítulo do hero legíveis nos dois temas para
  qualquer cor de desafio (texto e gradiente calculados para
  contraste ≥ 5,0 em todos os pontos); botão principal e
  quadradinhos pintados em cor sólida com texto garantido ≥ 4,5.
- **Atualização automática (v1.3.1, 28/12/2026):** o service worker novo
  ativa sem esperar fechar as abas (`skipWaiting` + `clients.claim`),
  apaga caches antigos, busca HTML/JS/CSS na rede primeiro (cache só como
  reserva offline) e a página recarrega uma única vez ao trocar o
  controlador — quem estava numa versão antiga recebe a nova ao reabrir
  ou recarregar, sem perder os dados do IndexedDB.

## Estrutura de arquivos

PWA estático, **sem build chain e sem bibliotecas/CDN** (padrão da casa,
igual aos outros sistemas vendáveis) — é só publicar os arquivos:

| Arquivo | Papel |
|---|---|
| `index.html` | Estrutura: ativação, 4 telas, navegação, modal |
| `styles.css` | Verde/dourado, tema claro/escuro, grade responsiva, impressão A4 |
| `logic.js` | Lógica pura (cálculos, sugestão, backup) — roda no navegador e no Node |
| `app.js` | Telas, IndexedDB, licença, PWA, compartilhar, lembrete |
| `manifest.webmanifest` | Nome Cofre 317, standalone, portrait, ícones maskable |
| `sw.js` | Service worker: cache do app shell, offline, aviso de nova versão |
| `icon.svg`, `icon-180/192/512.png` | Ícone próprio (moeda 317 + quadradinhos) |
| `tests/logic.test.js` | Testes automatizados da lógica |

Valores monetários são sempre **centavos inteiros**; formatação pt-BR
(`R$ 1.234,56`) e datas pt-BR.

## Como rodar localmente (teste)

Na pasta do projeto:

```bash
python3 -m http.server 8000
```

Abra `http://localhost:8000` no navegador (no celular, use o IP do
computador na mesma rede Wi-Fi, ex.: `http://192.168.0.10:8000`).

Você verá a **tela de ativação** (o produto já está registrado no servidor
oficial). Para testar contra um license-server local, abra a página
apontando para ele:

```
http://localhost:8000/?api=http://localhost:3333
```

(o endereço fica salvo no aparelho; para voltar ao servidor oficial, limpe
os dados do site no navegador).

## Como publicar no GitHub Pages

1. Crie um repositório novo (ex.: `cofre-317`) e envie **o conteúdo desta
   pasta** para a raiz dele.
2. Em *Settings → Pages*, publique a partir da branch principal, pasta `/`.
3. O endereço fica `https://<usuário>.github.io/cofre-317/` — todos os
   caminhos do app são relativos (`start_url: "."`, `scope: "."`), então
   funciona em subpasta sem ajuste.
4. Ao publicar uma versão nova, aumente a versão do cache em `sw.js`
   (`cofre-317-shell-v2` → `v3`...). Quem já usa vê o aviso
   "Tem uma versão nova" com botão de atualizar; os dados não são apagados.

## Instalar no Android e no iPhone

- **Android (Chrome):** abrir o link → botão **Instalar** dentro do app, ou
  menu ⋮ → *Instalar aplicativo*. Vira ícone na tela inicial.
- **iPhone (Safari):** abrir o link → botão **Compartilhar** →
  *Adicionar à Tela de Início*. O botão Instalar do app mostra esse passo a passo.
- Depois de instalado/ativado, funciona **sem internet** (a licença libera
  um período offline e revalida sozinha quando houver conexão).

## Testar o offline

1. Abra o app uma vez com internet (ativa a licença e guarda o app shell).
2. Ative o modo avião e reabra: o app abre, pinta quadradinhos e mostra o
   aviso de que está sem internet. Ao reconectar, nada precisa ser refeito.

## Backup e privacidade

- Desafios e depósitos ficam no **IndexedDB do aparelho**; o servidor de
  licenças só confere o código COFR (não recebe valores nem histórico).
- **Exportar backup** (Ajustes) gera um JSON com tudo; **Importar** valida o
  arquivo e pede confirmação antes de substituir os dados. É o caminho para
  trocar de celular sem perder o progresso.
- Como os dados são locais, limpar os dados do navegador/aplicativo apaga o
  progresso se não houver backup — o texto de Ajustes avisa isso.

## Limitação do lembrete local

O lembrete é **local** (Notification API do próprio aparelho), sem servidor
de push: ele aparece no horário escolhido se o aplicativo estiver aberto,
ou ao abrir o aplicativo depois do horário, e só se ainda não houver
depósito no período do ritmo escolhido (dia, semana ou mês). No Android instalado ele se comporta bem; no iPhone,
notificações de PWA exigem o app adicionado à Tela de Início e mesmo assim
podem não disparar com o app fechado. A permissão de notificação só é
pedida quando a pessoa liga o lembrete.

## Testes

```bash
node --test "tests/*.test.js"
```

Cobrem: os 317 valores (primeiro 10 centavos, último 12650, total 2006610 =
R$ 20.066,10), desafio personalizado, marcar/desmarcar, sugestão sem
ultrapassar o disponível em todas as estratégias (incl. soma exata e valor
menor que o menor pendente), round-trip de backup, persistência do estado
serializado, formatação pt-BR, ritmo para a data alvo, sequência, projeção,
conquistas, ritmo de economia diário/semanal/mensal (período, sequência,
projeção e troca sem perda), contas cadastradas (CRUD, principal, total por
conta, exclusão preservando o histórico, últimos dígitos inválidos
rejeitados) e backup novo/antigo.
