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

- **R$ 39 no Pix direto** e **R$ 49,90 no Mercado Livre** (preço do anúncio,
  não fica escrito dentro do aplicativo).
- Ativação por código **COFR-XXXX-XXXX-XXXX**, validado no servidor de
  licenças existente (`https://prevtech-license-server.onrender.com`),
  mesmo fluxo `activate`/`validate` dos outros produtos, com
  `product: "cofre-317"`.
- Acesso pensado para **36 meses em até 2 aparelhos** (celular + computador).
- Sem código de demonstração embutido.

### ⚠️ Pendência antes de vender

O produto **ainda não está registrado no servidor de licenças em produção**,
então a ativação real **vai falhar por enquanto** — isso é esperado nesta etapa.
Falta, com aprovação do Domingos:

1. Registrar o produto `cofre-317` (prefixo `COFR`, 36 meses, 2 aparelhos)
   no license-server e publicar.
2. Gerar um código de teste, ativar no celular e no computador, revogar depois.
3. Publicar esta pasta no GitHub Pages (repositório novo).
4. Criar o anúncio no Mercado Livre (kit de imagens sem dados de contato).

## O que o aplicativo faz

- **Início:** total guardado, falta, percentual, X de 317, barra de progresso,
  data alvo, quanto guardar por dia/semana/mês, sequência de dias, botão
  "Guardar hoje", instalar, gráficos SVG de evolução acumulada e depósitos
  por mês, projeção pelo ritmo dos últimos 30 dias (sem base suficiente, ele
  diz isso em vez de inventar número).
- **Tabela:** 317 quadradinhos tocáveis (4–5 colunas no celular, 10 em telas
  maiores, densidade alternável), confirmação com data, onde guardou
  (Caixinha/CDB/Poupança/Conta/Dinheiro vivo/Outro) e observação; modo rápido
  com desfazer; tocar em concluído mostra detalhes, edita ou desmarca;
  busca por valor (vírgula ou ponto), filtros todos/pendentes/concluídos e
  por faixa de valor, legenda das faixas e contador de resultados.
- **Guardar hoje:** informa o valor disponível e recebe sugestão de 1 a 6
  quadradinhos pendentes sem ultrapassar, o mais perto possível (soma exata
  quando existe), nas estratégias Livre, Menores primeiro, Maiores primeiro,
  Equilibrada e Aleatória; mostra total e sobra e pinta todos de uma vez.
- **Desafios personalizados:** vários desafios, criar com prévia (maior
  depósito, média, total), editar, arquivar, excluir, alternar e reiniciar —
  sempre com confirmação onde apaga dados. O desafio 317 já vem pronto.
- **Histórico:** mais recente primeiro, filtro por mês e local, total do
  período, editar/excluir refletindo em tabela, totais e gráficos.
- **Conquistas:** primeiro depósito, 10 quadradinhos, 25/50/75/100%
  (respeita `prefers-reduced-motion`), tela de conclusão com total, tempo,
  média/dia, compartilhar/arquivar/começar outro.
- **Compartilhar/imprimir:** imagem PNG do progresso (canvas) via Web Share
  API ou download; tabela imprimível A4 com valores e espaço para marcar.
- **Ajustes:** tema claro/escuro/automático, lembrete diário local, backup
  JSON exportar/importar com validação e confirmação, apagar tudo com
  confirmação reforçada (digitar APAGAR), instalar, versão e privacidade.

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

Você verá a **tela de ativação**. Como o produto ainda não existe no
servidor em produção, nenhum código ativa por enquanto. Para testar o
aplicativo completo antes disso, rode o license-server localmente já com o
produto `cofre-317` registrado (etapa seguinte) e abra a página apontando
para ele:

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
   (`cofre-317-shell-v1` → `v2`...). Quem já usa vê o aviso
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

## Limitação do lembrete diário

O lembrete é **local** (Notification API do próprio aparelho), sem servidor
de push: ele aparece no horário escolhido se o aplicativo estiver aberto,
ou ao abrir o aplicativo depois do horário, e só se ainda não houver
depósito no dia. No Android instalado ele se comporta bem; no iPhone,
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
serializado, formatação pt-BR, ritmo, sequência, projeção e conquistas.
