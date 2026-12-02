/**
 * Ajuste automático do tamanho das cartas: a mão e os jogos baixados encolhem (e se reposicionam)
 * para caber na tela sem rolagem. As funções de cálculo são puras; `useSize` mede a tela.
 */
import { useCallback, useRef, useState } from 'react';

export interface Size {
  width: number;
  height: number;
}

/** Mede um elemento e avisa quando o tamanho muda (ex.: giro da tela, mais cartas na mão). */
export function useSize<T extends HTMLElement>(): [(el: T | null) => void, Size] {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: T | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const read = () =>
      setSize((s) =>
        s.width === el.clientWidth && s.height === el.clientHeight
          ? s
          : { width: el.clientWidth, height: el.clientHeight },
      );
    read();
    observer.current = new ResizeObserver(read);
    observer.current.observe(el);
  }, []);
  return [ref, size];
}

// ───────────────────────────── mão ─────────────────────────────

/** Fração da largura da carta que fica à vista na mão (o índice ocupa ~37%). */
export const HAND_VISIBLE = 0.54;
const HAND_VISIBLE_MIN = 0.4;
/** Sobreposição vertical entre fileiras: o índice fica no topo, então ainda aparece. */
export const HAND_ROW_OVERLAP = 0.36;

export interface HandFit {
  /** largura de cada carta */
  w: number;
  /** fração da carta à vista (quanto menor, mais sobrepostas) */
  visible: number;
  /** quantidade de fileiras */
  rows: number;
}

/**
 * Escolhe o maior tamanho que deixa as `count` cartas na largura `width`, aumentando a
 * sobreposição aos poucos, depois encolhendo as cartas e, por fim, usando 2 ou 3 fileiras.
 */
export function fitHand(count: number, width: number, max: number, min: number): HandFit {
  if (count <= 1 || width <= 0) return { w: max, visible: HAND_VISIBLE, rows: 1 };
  for (const rows of [1, 2, 3]) {
    const per = Math.ceil(count / rows);
    if (per <= 1) return { w: max, visible: HAND_VISIBLE, rows };
    for (let w = max; w >= min; w--) {
      // grandes toleram menos sobreposição; as menores podem se sobrepor mais
      const floor = w >= max * 0.88 ? 0.46 : HAND_VISIBLE_MIN;
      const visible = (width / w - 1) / (per - 1);
      if (visible >= floor) return { w, visible: Math.min(HAND_VISIBLE, visible), rows };
    }
  }
  return { w: min, visible: HAND_VISIBLE_MIN, rows: 3 };
}

// ─────────────────────────── jogos baixados ───────────────────────────

const MELD_STEP = 0.53; // fração da carta à vista dentro de um jogo
const MELD_PAD_X = 4; // p-0.5 nos dois lados
const MELD_PAD_Y = 4; // p-0.5 em cima e embaixo; o selo da canastra fica sobre as cartas
const MELD_GAP = 8;
const SECTION_HEAD = 30; // título + respiro
const EMPTY_HINT = 26; // "Nenhum jogo ainda"

export const meldStep = (c: number): number => Math.round(c * MELD_STEP);
const meldWidth = (cards: number, c: number): number => c + (cards - 1) * meldStep(c) + MELD_PAD_X;

/** Altura que `counts` (cartas de cada jogo) ocupam com cartas de largura `c` em `width`. */
export function meldsHeight(counts: number[], c: number, width: number): number {
  if (counts.length === 0) return SECTION_HEAD + EMPTY_HINT;
  let rows = 1;
  let x = 0;
  for (const k of counts) {
    const w = meldWidth(k, c);
    if (w > width) return Number.POSITIVE_INFINITY;
    if (x > 0 && x + MELD_GAP + w > width) {
      rows++;
      x = w;
    } else x += (x > 0 ? MELD_GAP : 0) + w;
  }
  return SECTION_HEAD + rows * (Math.round(c * 1.4) + MELD_PAD_Y) + (rows - 1) * MELD_GAP;
}

export interface MeldFit {
  /** largura da carta nos jogos */
  c: number;
  /** altura necessária de cada área (peso para dividir o espaço) */
  theirNeed: number;
  mineNeed: number;
}

/**
 * Divide a altura entre os jogos dos adversários (em cima) e os seus (embaixo) e acha a maior
 * carta com que tudo cabe. Se nem a menor couber, sobra rolagem nas áreas.
 */
export function fitMelds(a: {
  theirCounts: number[];
  mineCounts: number[];
  theirWidth: number;
  mineWidth: number;
  /** altura livre para as duas áreas (sem a faixa central) */
  height: number;
  /** altura mínima da área de cima (assentos laterais) */
  theirFloor: number;
  mineFloor: number;
  max: number;
  min: number;
  /** celular deitado: as duas áreas ficam lado a lado, cada uma com a altura toda */
  side?: boolean;
}): MeldFit {
  const total = (n: { theirNeed: number; mineNeed: number }) =>
    a.side ? Math.max(n.theirNeed, n.mineNeed) : n.theirNeed + n.mineNeed;
  const needs = (c: number) => ({
    theirNeed: Math.max(
      a.theirFloor,
      a.theirCounts.length ? meldsHeight(a.theirCounts, c, a.theirWidth) : 0,
    ),
    mineNeed: Math.max(a.mineFloor, meldsHeight(a.mineCounts, c, a.mineWidth)),
  });
  if (a.height <= 0 || a.theirWidth <= 0 || a.mineWidth <= 0) return { c: a.max, ...needs(a.max) };
  for (let c = a.max; c >= a.min; c--) {
    const n = needs(c);
    if (total(n) <= a.height) return { c, ...n };
  }
  const n = needs(a.min);
  return {
    c: a.min,
    // jogo largo demais para a área: as áreas dividem o que há e rolam
    theirNeed: Number.isFinite(n.theirNeed) ? n.theirNeed : a.theirFloor,
    mineNeed: Number.isFinite(n.mineNeed) ? n.mineNeed : a.mineFloor,
  };
}
