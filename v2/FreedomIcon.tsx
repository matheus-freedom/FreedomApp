import React from 'react';

/*
 * Ícones exclusivos da Freedom, no mesmo estilo voxel do Fred.
 * Gerados no Gemini a partir das figuras do app e recortados com fundo transparente.
 * Os arquivos ficam em public/icones/<nome>.webp (no máximo 192 px de lado).
 *
 * Quando usar: em conteúdo (habilidades, categorias, prêmios, sequência de acertos).
 * Controles da interface (voltar, fechar, setas, som) continuam com os ícones de linha
 * do lucide, que ficam mais nítidos em tamanho pequeno.
 */
export type IconeFreedom =
  | 'gramatica' | 'flashcards' | 'livro' | 'fone' | 'lapis' | 'maleta'
  | 'aviao' | 'balao' | 'microfone'
  | 'tocha' | 'chama' | 'coroa' | 'trofeu' | 'medalha-ouro' | 'medalha-prata' | 'medalha-bronze'
  | 'estrela' | 'moeda' | 'raio' | 'espadas' | 'presente'
  // reserva: primeira versão da Gramática, trocada a pedido do Matheus
  | 'quebra-cabeca';

interface Props {
  nome: IconeFreedom;
  /** lado da caixa em px; a figura cabe inteira dentro dela */
  tamanho?: number;
  /** texto para leitores de tela; sem ele o ícone é decorativo */
  rotulo?: string;
  className?: string;
  style?: React.CSSProperties;
}

const FreedomIcon: React.FC<Props> = ({ nome, tamanho = 24, rotulo, className, style }) => (
  <img
    src={`/icones/${nome}.webp`}
    width={tamanho}
    height={tamanho}
    alt={rotulo || ''}
    aria-hidden={rotulo ? undefined : true}
    draggable={false}
    decoding="async"
    className={className ? `v2-icone ${className}` : 'v2-icone'}
    style={{ width: tamanho, height: tamanho, objectFit: 'contain', flexShrink: 0, ...style }}
  />
);

export default FreedomIcon;
