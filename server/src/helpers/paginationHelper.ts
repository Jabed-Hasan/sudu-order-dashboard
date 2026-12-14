import type { PageMeta } from '../../../shared/orders.js';

/** Turns page/limit into an SQL offset. */
const calculatePagination = ({ page, limit }: { page: number; limit: number }) => ({
  page,
  limit,
  skip: (page - 1) * limit,
});

const buildMeta = ({ page, limit, total }: { page: number; limit: number; total: number }): PageMeta => ({
  page,
  limit,
  total,
  totalPages: Math.max(1, Math.ceil(total / limit)),
});

export const paginationHelper = { calculatePagination, buildMeta };
