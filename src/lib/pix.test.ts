import { describe, expect, it } from 'vitest';
import { chavePix, crc16, pixCopiaECola, pixParaReceber, pixValido } from './pix';

describe('PIX copia e cola', () => {
  it('CRC16 confere com o exemplo do manual do BR Code', () => {
    const exemplo = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
    expect(crc16(exemplo)).toBe('1D3D');
  });

  it('monta o código com valor, nome sem acento e identificador', () => {
    const c = pixCopiaECola({ chave: 'aluguel@exemplo.com.br', nome: 'Imobiliária São João', cidade: 'Porto Alegre', valor: 185050, txid: 'CON-001/2026-12' });
    expect(c).toContain('0014br.gov.bcb.pix0122aluguel@exemplo.com.br');
    expect(c).toContain('5407' + '1850.50');
    expect(c).toContain('5920IMOBILIARIA SAO JOAO');
    expect(c).toContain('6012PORTO ALEGRE');
    expect(c).toContain('0512CON001202612');
    expect(pixValido(c)).toBe(true);
    expect(pixValido(c.slice(0, -1) + '0')).toBe(c.endsWith('0'));
  });

  it('entende a chave do jeito que a pessoa digita', () => {
    expect(chavePix('Aluguel@Exemplo.com.br')).toEqual({ tipo: 'e-mail', chave: 'aluguel@exemplo.com.br' });
    expect(chavePix('529.982.247-25')).toEqual({ tipo: 'CPF', chave: '52998224725' });
    expect(chavePix('11.222.333/0001-81')).toEqual({ tipo: 'CNPJ', chave: '11222333000181' });
    expect(chavePix('(51) 99812-4410')).toEqual({ tipo: 'celular', chave: '+5551998124410' });
    expect(chavePix('51998124410')).toEqual({ tipo: 'celular', chave: '+5551998124410' });
    expect(chavePix('+55 51 99812-4410')).toEqual({ tipo: 'celular', chave: '+5551998124410' });
    expect(chavePix('123E4567-E12B-12D1-A456-426655440000')).toEqual({ tipo: 'chave aleatória', chave: '123e4567-e12b-12d1-a456-426655440000' });
    expect(chavePix('')).toBeUndefined();
    expect(chavePix('banco do brasil')).toBeUndefined();
    expect(chavePix('(51) 3333-4444')).toBeUndefined();
    expect(chavePix('529.982.247-26')).toBeUndefined();
  });

  it('sem chave reconhecida ou sem valor, não gera código', () => {
    expect(pixParaReceber({ chave: 'xyz', nome: 'A', valor: 100, txid: '1' })).toBeUndefined();
    expect(pixParaReceber({ chave: 'a@b.com', nome: 'A', valor: 0, txid: '1' })).toBeUndefined();
    expect(pixParaReceber({ chave: '(51) 99812-4410', nome: '', valor: 100, txid: '' })).toContain('0114+5551998124410');
  });
});
