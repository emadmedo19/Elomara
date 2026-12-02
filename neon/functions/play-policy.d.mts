export const PLAY_PACKAGE: string;
export function playProductsForProperty(propertyKind: string): string[];
export interface PlaySubscription {
 lineItems?: Array<{productId?:string;expiryTime?:string;offerDetails?:{basePlanId?:string;offerId?:string};autoRenewingPlan?:{autoRenewEnabled?:boolean}}>;
 subscriptionState?:string;
}
export function verifiedEntitlement(purchase: PlaySubscription, now?: number): {plan:'monthly'|'annual';propertyKind:'building'|'compound'|'village';product:string;basePlan:string;state:string;active:boolean;pending:boolean;expiresAt:string|null;autoRenewing:boolean};
