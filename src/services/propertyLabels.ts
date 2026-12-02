import type { PropertyKind } from '../types';

export const propertyLabels: Record<PropertyKind, string> = {
  building: 'عمارة',
  compound: 'كومباوند',
  village: 'قرية',
};

export const unitLabels = {
  building: { singular: 'شقة', plural: 'الشقق' },
  compound: { singular: 'وحدة', plural: 'الوحدات' },
  village: { singular: 'فيلا', plural: 'الفيلات' },
};

export function recognizedPropertyKind(value: unknown): PropertyKind {
  return value === 'compound' || value === 'village' ? value : 'building';
}
