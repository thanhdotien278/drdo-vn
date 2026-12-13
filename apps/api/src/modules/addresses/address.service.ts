import { withMongoTransaction } from '../../db/withMongoTransaction.js';
import { Types, type ClientSession } from 'mongoose';
import { z } from 'zod';
import { AddressModel, type AddressDocument } from '../../models/Address.js';
import { UserModel } from '../../models/User.js';
import { ApiError } from '../../utils/apiError.js';
import { parseInput } from '../../utils/validate.js';
import { toAddressDto, type AddressDto } from './address.dto.js';

/** Story 3.3 — saved shipping addresses; no postal code (FR-09.6). */
const addressBodySchema = z.object({
  fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên').max(120),
  phone: z.string().trim().min(8, 'Số điện thoại không hợp lệ').max(20),
  line1: z.string().trim().min(1, 'Vui lòng nhập địa chỉ').max(200),
  line2: z.string().trim().max(200).optional().default(''),
  ward: z.string().trim().min(1, 'Vui lòng nhập phường/xã').max(120),
  district: z.string().trim().min(1, 'Vui lòng nhập quận/huyện').max(120),
  province: z.string().trim().min(1, 'Vui lòng nhập tỉnh/thành phố').max(120),
  isDefault: z.boolean().optional(),
});

export async function listAddresses(userId: string): Promise<AddressDto[]> {
  const addresses = await AddressModel.find({ userId })
    .sort({ isDefault: -1, createdAt: 1 })
    .exec();
  return addresses.map(toAddressDto);
}

// Serialize even the first two inserts, when there is no address to lock yet.
function changeAddresses<T>(userId: string, work: (session: ClientSession) => Promise<T>) {
  return withMongoTransaction(async (session) => {
    await UserModel.updateOne({ _id: userId }, { $inc: { __v: 1 } }, { session, timestamps: false });
    return work(session);
  });
}

async function clearDefaults(userId: string, target: Types.ObjectId, session: ClientSession) {
  await AddressModel.updateMany(
    { userId, _id: { $ne: target }, isDefault: true },
    { $set: { isDefault: false } },
    { session },
  );
}

export async function createAddress(userId: string, input: unknown): Promise<AddressDto> {
  const data = parseInput(addressBodySchema, input);
  return changeAddresses(userId, async (session) => {
    const isDefault = data.isDefault === true || !(await AddressModel.exists({ userId }).session(session));
    const address = new AddressModel({ ...data, userId, isDefault });
    if (isDefault) await clearDefaults(userId, address._id, session);
    await address.save({ session });
    return toAddressDto(address);
  });
}

export async function updateAddress(
  userId: string,
  addressId: string,
  input: unknown,
): Promise<AddressDto> {
  const { isDefault, ...fields } = parseInput(addressBodySchema.partial(), input);
  if (!Types.ObjectId.isValid(addressId)) throw ApiError.notFound('Không tìm thấy địa chỉ');
  return changeAddresses(userId, async (session) => {
    const address = await AddressModel.findOne({ _id: addressId, userId }).session(session);
    if (!address) throw ApiError.notFound('Không tìm thấy địa chỉ');

    let next: AddressDocument | null = null;
    if (isDefault === true) {
      await clearDefaults(userId, address._id, session);
      address.isDefault = true;
    } else if (isDefault === false && address.isDefault) {
      next = await AddressModel.findOne({ userId, _id: { $ne: address._id } })
        .sort({ createdAt: 1 }).session(session);
      if (next) address.isDefault = false;
    }
    address.set(fields);
    await address.save({ session });
    if (next) {
      next.isDefault = true;
      await next.save({ session });
    }
    return toAddressDto(address);
  });
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
  if (!Types.ObjectId.isValid(addressId)) throw ApiError.notFound('Không tìm thấy địa chỉ');
  await changeAddresses(userId, async (session) => {
    const address = await AddressModel.findOneAndDelete({ _id: addressId, userId }, { session });
    if (!address) throw ApiError.notFound('Không tìm thấy địa chỉ');
    if (address.isDefault) {
      await AddressModel.findOneAndUpdate({ userId }, { isDefault: true }, { sort: { createdAt: 1 }, session });
    }
  });
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<AddressDto> {
  return updateAddress(userId, addressId, { isDefault: true });
}
