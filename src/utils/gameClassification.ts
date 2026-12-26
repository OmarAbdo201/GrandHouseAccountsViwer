import { Game } from '../types';

// Update 15: games vs packages.
// A stored is_package value (true/false) is a manual choice and always wins.
// When it is null (auto), a name containing '+' is a package.
export function isPackageName(name: string): boolean {
  return name.includes('+');
}

export function effectiveIsPackage(
  name: string,
  stored: boolean | null | undefined
): boolean {
  return stored ?? isPackageName(name);
}

export function groupGames(games: Game[]): { games: Game[]; packages: Game[] } {
  return {
    games: games.filter((g) => !g.isPackage),
    packages: games.filter((g) => g.isPackage),
  };
}
