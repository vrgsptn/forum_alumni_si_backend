import { prisma } from "../../config/db";
import { AppError } from "../../utils/response";
import { sanitizeSocialLink } from "../../utils/userSerializer";
import type {
  SocialLinkCreateInput,
  SocialLinkUpdateInput,
} from "./socialLinks.schema";

export const MAX_SOCIAL_LINKS_PER_USER = 15;

export async function listMySocialLinks(userId: string) {
  const links = await prisma.userSocialLink.findMany({
    where: { userId },
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
  });
  return links.map(sanitizeSocialLink);
}

export async function createMySocialLink(
  userId: string,
  input: SocialLinkCreateInput
) {
  const existingCount = await prisma.userSocialLink.count({ where: { userId } });
  if (existingCount >= MAX_SOCIAL_LINKS_PER_USER) {
    throw new AppError(
      400,
      "SOCIAL_LINK_LIMIT",
      `Maksimal ${MAX_SOCIAL_LINKS_PER_USER} link sosial per akun.`
    );
  }

  const created = await prisma.userSocialLink.create({
    data: {
      userId,
      platform: input.platform,
      label: input.label,
      url: input.url,
      displayOrder: input.displayOrder ?? 0,
    },
  });
  return sanitizeSocialLink(created);
}

export async function updateMySocialLink(
  userId: string,
  linkId: string,
  input: SocialLinkUpdateInput
) {
  const existing = await prisma.userSocialLink.findFirst({
    where: { id: linkId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "SOCIAL_LINK_NOT_FOUND",
      "Link sosial tidak ditemukan atau bukan milik Anda."
    );
  }

  const updated = await prisma.userSocialLink.update({
    where: { id: linkId },
    data: input,
  });
  return sanitizeSocialLink(updated);
}

export async function deleteMySocialLink(userId: string, linkId: string) {
  const existing = await prisma.userSocialLink.findFirst({
    where: { id: linkId, userId },
  });
  if (!existing) {
    throw new AppError(
      404,
      "SOCIAL_LINK_NOT_FOUND",
      "Link sosial tidak ditemukan atau bukan milik Anda."
    );
  }

  await prisma.userSocialLink.delete({ where: { id: linkId } });
  return { id: linkId };
}
