export const plural = (count: number, noun: string) => `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`;

export const titleCase = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
