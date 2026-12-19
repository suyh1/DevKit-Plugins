export function key(name: string): string;
export function permitted(name: string): boolean;
export function namesFor(names: string[], options: Record<string, string | undefined>, onTooLong?: (index: number) => string): string[];
