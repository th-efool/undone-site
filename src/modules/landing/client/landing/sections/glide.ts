const set = (node: HTMLElement | SVGElement, name: string, value: number) => {
  const next = value.toFixed(4);
  if (node.style.getPropertyValue(`--${name}`) !== next) node.style.setProperty(`--${name}`, next);
};

/**
 * Moves a picture: every part names the values it uses in `data-glides`, and gets those as custom properties. Never set them on
 * the whole picture: a browser then works out every element in it again on every frame, which is what made phones stutter.
 */
export function glide(picture: HTMLElement | null, values: Record<string, number>) {
  picture?.querySelectorAll<HTMLElement | SVGElement>('[data-glides]').forEach((node) => {
    for (const name of node.dataset.glides!.split(' ')) set(node, name, values[name]);
  });
}
