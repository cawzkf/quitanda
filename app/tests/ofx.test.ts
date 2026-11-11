import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeOfx, parseOfx } from '../src/lib/import/ofx.ts'

const sgml = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
ENCODING:USASCII
CHARSET:1252

<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS>
<CURDEF>BRL
<BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261102120000[-3:BRT]
<TRNAMT>-150,90
<FITID>A1
<MEMO>Pão de Açúcar
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261105
<TRNAMT>3800.00
<FITID>A2
<NAME>SALARIO
<MEMO>Folha de pagamento
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261110
<TRNAMT>-1.300,00
<FITID>A3
<MEMO>PAGAMENTO DE FATURA &amp; ENCARGOS
</STMTTRN>
</BANKTRANLIST>
</STMTRS></STMTTRNRS></BANKMSGSRSV1>
</OFX>`

test('OFX: extrato de banco em Windows-1252 com vírgula decimal e pagamento de fatura', () => {
  // Arrange
  const bytes = new Uint8Array(Buffer.from(sgml, 'latin1'))

  // Act
  const entries = parseOfx(decodeOfx(bytes))

  // Assert
  assert.deepEqual(entries, [
    {
      date: '2026-11-02',
      kind: 'expense',
      description: 'Pão de Açúcar',
      amount: 15_090,
      category: 'Sem categoria',
      sourceKey: 'A1',
    },
    {
      date: '2026-11-05',
      kind: 'income',
      description: 'SALARIO · Folha de pagamento',
      amount: 380_000,
      category: 'Sem categoria',
      sourceKey: 'A2',
    },
    {
      date: '2026-11-10',
      kind: 'expense',
      description: 'PAGAMENTO DE FATURA & ENCARGOS',
      amount: 130_000,
      category: 'Dívidas',
      sourceKey: 'A3',
    },
  ])
})

test('OFX: versão XML em UTF-8', () => {
  // Arrange
  const xml = `<?xml version="1.0" encoding="UTF-8"?><?OFX OFXHEADER="200" VERSION="220"?>
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20261103</DTPOSTED><TRNAMT>-42.50</TRNAMT><FITID>X9</FITID><NAME>Farmácia</NAME></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`

  // Act
  const entries = parseOfx(decodeOfx(new TextEncoder().encode(xml)))

  // Assert
  assert.equal(entries.length, 1)
  assert.equal(entries[0].description, 'Farmácia')
  assert.equal(entries[0].amount, 4_250)
  assert.equal(entries[0].sourceKey, 'X9')
})

test('OFX: no extrato do cartão entram só as compras', () => {
  // Arrange
  const card = `<OFX><CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261104<TRNAMT>-89.90<FITID>C1<MEMO>Restaurante</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>1300.00<FITID>C2<MEMO>Pagamento recebido</STMTTRN>
</BANKTRANLIST></CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`

  // Act
  const entries = parseOfx(card)

  // Assert
  assert.deepEqual(
    entries.map((entry) => [entry.description, entry.kind, entry.amount]),
    [['Restaurante', 'expense', 8_990]],
  )
})

test('OFX: arquivo que não é OFX é recusado', () => {
  // Arrange
  const csv = 'data;descricao;valor\n2026-11-01;Mercado;-10,00'

  // Act
  const read = () => parseOfx(csv)

  // Assert
  assert.throws(read, /OFX não reconhecido/)
})
