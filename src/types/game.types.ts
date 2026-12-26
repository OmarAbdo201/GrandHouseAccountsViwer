export interface Game {
  id: string;
  name: string;
  slug: string;
  createdAt: string;
  // Effective classification: manual choice when stored, else '+' in name.
  isPackage: boolean;
  // True when the user moved it manually (stored value wins over auto).
  isPackageManual: boolean;
}

export interface CreateGameInput {
  name: string;
  slug?: string;
  isPackage?: boolean;
}
