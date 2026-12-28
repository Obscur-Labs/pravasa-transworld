import PromoCode, { IPromoCode } from '../models/PromoCode';
import type { IUser } from '../models/User';

/** Counts a code as used before the price changes, so a code for 10 customers is never used 11 times. */
export async function takePromo(code: string, target: { _id: unknown; referenceId: string }, user: Pick<IUser, '_id' | 'name' | 'email'>): Promise<IPromoCode | null> {
  return PromoCode.findOneAndUpdate(
    {
      code, isActive: true, isDeleted: { $ne: true }, 'usedBy.applicationId': { $ne: target._id },
      $and: [
        { $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
        { $or: [{ usageLimit: { $in: [null, 0] } }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] },
      ],
    },
    {
      $inc: { usageCount: 1 },
      $push: { usedBy: { user: user._id, userName: user.name, userEmail: user.email, applicationId: target._id, applicationRef: target.referenceId, usedAt: new Date(), discountApplied: 0 } },
    },
    { new: true },
  );
}

export const promoWorth = (promo: IPromoCode, price: number) =>
  Math.min(Math.floor(price), Math.round(promo.discountType === 'percentage' ? (price * promo.discountValue) / 100 : promo.discountValue));

export const setPromoWorth = (code: string, target: unknown, amount: number) =>
  PromoCode.updateOne({ code, 'usedBy.applicationId': target }, { $set: { 'usedBy.$.discountApplied': amount } });

/** Gives a use back when the code comes off the price again. */
export const giveBackPromo = (code: string, target: unknown) =>
  PromoCode.updateOne({ code, 'usedBy.applicationId': target, usageCount: { $gt: 0 } }, { $inc: { usageCount: -1 }, $pull: { usedBy: { applicationId: target } } });
