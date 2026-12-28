import { z } from "zod";
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export const pageArgs = (p: { page: number; pageSize: number }) => ({ skip: (p.page - 1) * p.pageSize, take: p.pageSize });
export const pageResult = <T>(data: T[], total: number, p: { page: number; pageSize: number }) => ({ data, page: p.page, pageSize: p.pageSize, total });
