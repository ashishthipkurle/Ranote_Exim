export enum ProductCategory {
  CHEMICALS = 'CHEMICALS',
  MACHINES = 'MACHINES',
  TEXTILES = 'TEXTILES',
  MEDICAL = 'MEDICAL',
  HANDICRAFTS = 'HANDICRAFTS',
  FOOD = 'FOOD',
  ELECTRONICS = 'ELECTRONICS',
  AUTOMOTIVE = 'AUTOMOTIVE',
  CONSTRUCTION = 'CONSTRUCTION',
  AGRICULTURE = 'AGRICULTURE',
  OTHER = 'OTHER'
}

export interface HomeAdVideoDTO {
  id: string;
  title: string;
  subtitle: string | null;
  videoUrl: string;
  publicId: string | null;
  ctaText: string | null;
  ctaLink: string | null;
  orderIndex: number;
  isActive: boolean;
  duration: number | null;
  createdAt: string;
  updatedAt: string;
}
