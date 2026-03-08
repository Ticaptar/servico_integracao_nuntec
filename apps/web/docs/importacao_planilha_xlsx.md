# Importacao de Planilha `.xlsx` (Realizado por Departamento)

Esta documentacao define o **padrao da planilha** aceito pelo botao `Importar Planilha` no modulo `Lancamentos Mensais`.

## Objetivo

Ao importar uma planilha `.xlsx`, o sistema:

- vincula os dados ao **departamento selecionado na tela**
- faz `upsert` das contas em `gf_conta_contabil`
- faz `upsert` dos lancamentos em `gf_lancamento_mensal`
- **nao duplica** dados (atualiza se a chave ja existir)

## Regras da importacao

- Formato aceito: **`.xlsx`**
- Aba utilizada: **primeira aba da planilha**
- Departamento: **sempre o departamento selecionado no sistema**
- Somente valores diferentes de zero sao gravados
- Meses aceitos: `2025` e `2026` (no formato `jan/25`, `fev/26`, etc.)

## Padrao obrigatorio da planilha

### Estrutura

- **Linha 5**: cabecalho
- **Linha 6 em diante**: dados

### Colunas obrigatorias no cabecalho (linha 5)

O importador procura estas colunas (ou equivalentes do mesmo template):

- `Conta Contabil` (codigo da conta)
- `Descricao das contas`
- `Centro de Custo`
- `Nome Centro de custo`
- Colunas mensais no formato `mmm/aa` (ex.: `jan/25`, `fev/25`, `jan/26`)

## Exemplo visual (layout esperado)

Observacao: abaixo e um **exemplo de estrutura**, nao precisa ter exatamente os mesmos valores.

| Linha | Conta Contabil | Descricao das contas | Centro de Custo | Nome Centro de custo | jan/25 | fev/25 | mar/25 | jan/26 |
|---|---|---|---|---|---:|---:|---:|---:|
| 5 | Conta Contabil | Descricao das contas | Centro de Custo | Nome Centro de custo | jan/25 | fev/25 | mar/25 | jan/26 |
| 6 | 4.01.01.01.01 | SALARIOS | 1.01.01 | ADMINISTRATIVO | 7.702,38 | 9.340,82 | 9.340,82 | - |
| 7 | 4.01.01.01.02 | PRO LABORE | 1.01.01 | ADMINISTRATIVO | - | - | - | - |
| 8 | 4.01.01.01.03 | COMISSAO | 1.01.01 | ADMINISTRATIVO | 120,00 | 0,00 | - | 50,00 |

## Formato dos valores

Aceito:

- `1.234,56`
- `1234,56`
- `-` (considerado zero)
- vazio (considerado zero)

Nao recomendado:

- texto como `N/A`, `sem valor`, etc.

## Mapeamento para o banco

### `gf_conta_contabil`

Chave de `upsert`:

- `(departamento_id, codigo)`

Campos atualizados pela importacao:

- `nome`
- `centro_custo`
- `centro_custo_nome`
- `ativo = true`

### `gf_lancamento_mensal`

Chave de `upsert`:

- `(departamento_id, conta_id, ano, mes)`

Campos atualizados pela importacao:

- `valor`
- `atualizado_por`
- `atualizado_em`

## Erros comuns (e como corrigir)

### 1) `Cabecalho nao encontrado`

Causa comum:

- cabecalho nao esta na linha 5
- nomes das colunas foram alterados demais

Como corrigir:

- use o mesmo template padrao
- mantenha a linha 5 como cabecalho

### 2) `Nenhuma coluna mensal encontrada`

Causa comum:

- meses escritos fora do padrao (`Janeiro/2025`, `Jan-25`, etc.)

Como corrigir:

- use `jan/25`, `fev/25`, `mar/25` ...

### 3) Importou mas faltaram lancamentos

Causa comum:

- celulas com texto em vez de numero
- valores zerados (`-` / vazio) nao sao gravados

Como corrigir:

- garantir que os valores sejam numericos no padrao da planilha

## Checklist antes de importar

- arquivo esta em `.xlsx`
- departamento correto esta selecionado no sistema
- cabecalho esta na linha 5
- dados comecam na linha 6
- meses estao no formato `jan/25`, `fev/25`, ...
- colunas obrigatorias estao presentes

## Observacao sobre imagem

No momento a documentacao foi gerada em texto com exemplo visual em tabela.
Se quiser, eu posso gerar uma **versao com imagem/screenshot anotado** do template e salvar em `docs/`.
