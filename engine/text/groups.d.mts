export type CapWord = { w: string; s: number; e: number; g?: number; show?: string };
export declare const groupWords: (W: CapWord[], cap?: number) => number[];
export declare const applyShow: (W: CapWord[], rows: { say?: string; show?: string }[]) => CapWord[];
