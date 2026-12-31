import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as store from "./store";
import { poRepository } from "./po-store";
import type { Customer, DocumentRecord, Settings } from "./types";

export const qk = {
  documents: ["documents"],
  customers: ["customers"],
  settings: ["settings"],
  purchaseOrders: ["purchase-orders"],
} as const;

export function useDocuments(enabled = true) {
  return useQuery({ queryKey: qk.documents, queryFn: store.listDocuments, enabled });
}
export function usePurchaseOrders(enabled = true) {
  return useQuery({ queryKey: qk.purchaseOrders, queryFn: () => poRepository.list(), enabled });
}
export function useCustomers() {
  return useQuery({ queryKey: qk.customers, queryFn: store.listCustomers });
}
export function useSettings() {
  return useQuery({ queryKey: qk.settings, queryFn: store.getSettings });
}

export function useSaveDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: DocumentRecord) => store.putDocument(d),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.documents });
      qc.invalidateQueries({ queryKey: ["cloud-history"] });
      qc.invalidateQueries({ queryKey: ["document"] });
      qc.invalidateQueries({ queryKey: ["next-cloud-number"] });
    },
  });
}
export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => store.deleteDocument(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.documents });
      qc.invalidateQueries({ queryKey: ["cloud-history"] });
      qc.invalidateQueries({ queryKey: ["document"] });
      qc.invalidateQueries({ queryKey: ["next-cloud-number"] });
    },
  });
}
export function useSaveCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (c: Customer) => store.putCustomer(c),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.customers }),
  });
}
export function useDeleteCustomer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => store.deleteCustomer(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.customers }),
  });
}
export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Settings) => store.saveSettings(s),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.settings }),
  });
}
