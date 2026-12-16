/** Oferta como veio da fonte, antes de passar pelo motor de afiliado. */
export interface RawOffer {
  /** Chave estável na fonte (ex.: "promobit:3330720") — evita reprocessar o mesmo item a cada rodada. */
  sourceKey: string;
  title: string;
  /** Links candidatos, em ordem; o primeiro que chegar numa loja oficial com a sua tag vence. */
  urls: string[];
  price: number;
  oldPrice: number | null;
  coupon: string | null;
  imageUrl: string | null;
  /** Foto de reserva (ex.: foto do post do Telegram, que às vezes é a arte do canal): só se a página do produto não tiver uma. */
  fallbackImageUrl?: string;
}
