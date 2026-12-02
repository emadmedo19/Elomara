import type { PropertyKind } from '../types';

export function playProductId(propertyKind: PropertyKind, plan: 'monthly' | 'annual') {
  return `elomara_${propertyKind}_${plan}`;
}
