export interface Game {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
}

export interface CreateGameInput {
  name: string;
  slug?: string;
}
