import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { DEFAULT_PREFIXES, DEFAULT_RECEIPT, DEFAULT_TAX, type DocumentKind, type DocumentsDto } from "@pos/shared";
import { api } from "./api";

export const documentsQuery = { queryKey: ["documents"], queryFn: () => api.get<DocumentsDto>("/settings/documents"), staleTime: 300_000 } as const;

/** What printed documents say, plus `docNo` to show a number with its prefix. */
export function useDocuments() {
  const q = useQuery(documentsQuery);
  const prefixes = q.data?.prefixes ?? DEFAULT_PREFIXES;
  const docNo = useCallback((kind: DocumentKind, n: number) => `${prefixes[kind]}${n}`, [prefixes]);
  return { receipt: q.data?.receipt ?? DEFAULT_RECEIPT, prefixes, tax: q.data?.tax ?? DEFAULT_TAX, docNo };
}
