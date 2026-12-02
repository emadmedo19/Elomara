import type { PropertyKind } from '../types';

export function playProductId(propertyKind: PropertyKind, plan: 'monthly' | 'annual') {
  return `elomara_${propertyKind}_${plan}`;
}

export const subscriptionPropertyLabels: Record<PropertyKind, string> = {
  building: 'عمارة',
  compound: 'كومباوند',
  village: 'قرية',
};
