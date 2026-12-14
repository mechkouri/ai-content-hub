// Pure helpers for the client's own photos: the name each one gets, and which files are pictures.

export const isPicture = (name: string) => /^[^.].*\.(jpe?g|png|webp|gif)$/i.test(name);

/**
 * The words the app will choose the photo by: the folders inside the chosen one, then the file name. The chosen
 * folder itself ("Photos", "DCIM") says nothing.
 */
export function photoName(relativePath: string, fileName: string): string {
  const folders = relativePath.split('/').slice(1, -1);
  const stem = fileName.replace(/\.[^.]*$/, '');
  const name = [...folders, stem].join(' ').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return `${name.slice(0, 90) || 'photo'}.jpg`;
}
