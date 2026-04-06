"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Calculator, Download, Pencil, Plus, RotateCcw, Save, Search, Trash2, Vault } from "lucide-react";

type Denom = { key: string; label: string; value: number };
type SafeMaster = { code: string; name: string };

type CashRecord = {
  id: string;
  date: string;
  safeCode: string;
  safeName: string;
  counterName: string;
  checkerName: string;
  closingDivision: string;
  physicalCountTime: string;
  ledgerConfirmed: boolean;
  ledgerAmount: string;
  prevDayClosingAmount: string;
  cashTransferIn: string;
  cashTransferOut: string;
  checkCount: string;
  checkAmount: string;
  diffReason: string;
  memo: string;
  status: string;
  finalConfirmed: boolean;
  savedAt?: string;
  [key: string]: string | boolean | undefined;
};

const STORAGE_KEY = "cash-reconciliation-mobile-v1";

const DENOMS: Denom[] = [
  { key: "bill50000", label: "5만원", value: 50000 },
  { key: "bill10000", label: "1만원", value: 10000 },
  { key: "bill5000", label: "5천원", value: 5000 },
  { key: "bill1000", label: "1천원", value: 1000 },
  { key: "coin500", label: "500원", value: 500 },
  { key: "coin100", label: "100원", value: 100 },
  { key: "coin50", label: "50원", value: 50 },
  { key: "coin10", label: "10원", value: 10 },
];

const SAFE_MASTER: SafeMaster[] = [
  { code: "SAFE-001", name: "사무실" },
  { code: "SAFE-002", name: "프런트" },
  { code: "SAFE-003", name: "교환기" },
];

const DIFF_REASONS = ["장부 미마감", "미기록 수입", "미기록 지출", "단순 계수 오류", "시재 이관 누락", "수표 처리 차이", "임시 보관 현금", "기타"] as const;
const STATUS_OPTIONS = ["실사만 완료", "장부대사 대기", "일치", "과다", "부족", "확인완료"] as const;
const EMPTY_COUNTS: Record<string, string> = Object.fromEntries(DENOMS.map((d) => [d.key, ""]));

function defaultForm(): CashRecord {
  return {
    id: "",
    date: new Date().toISOString().slice(0, 10),
    safeCode: SAFE_MASTER[0].code,
    safeName: SAFE_MASTER[0].name,
    counterName: "",
    checkerName: "",
    closingDivision: "당일 마감 전",
    physicalCountTime: "",
    ledgerConfirmed: false,
    ledgerAmount: "",
    prevDayClosingAmount: "",
    cashTransferIn: "",
    cashTransferOut: "",
    checkCount: "",
    checkAmount: "",
    diffReason: "",
    memo: "",
    status: "실사만 완료",
    finalConfirmed: false,
    ...EMPTY_COUNTS,
  };
}

function toNumber(value: unknown): number {
  const parsed = Number(String(value ?? "").replace(/,/g, "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function sanitizeNumericInput(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function formatWon(value: number): string {
  return `${Math.round(value || 0).toLocaleString("ko-KR")}원`;
}

function calcDenomTotal(record: CashRecord): number {
  return DENOMS.reduce((sum, denom) => sum + toNumber(record[denom.key]) * denom.value, 0);
}

function calcRealCashTotal(record: CashRecord): number {
  return calcDenomTotal(record) + toNumber(record.checkAmount);
}

function calcExpectedReference(record: CashRecord): number {
  return toNumber(record.prevDayClosingAmount) + toNumber(record.cashTransferIn) - toNumber(record.cashTransferOut);
}

function deriveStatus(record: CashRecord): string {
  if (record.ledgerAmount === "") return record.status === "실사만 완료" ? "실사만 완료" : "장부대사 대기";
  if (record.finalConfirmed) return "확인완료";
  const diff = toNumber(record.ledgerAmount) - calcRealCashTotal(record);
  if (diff === 0) return "일치";
  return diff > 0 ? "과다" : "부족";
}

function exportCSV(records: CashRecord[]) {
  const headers = [
    "일자", "금고코드", "금고명", "실사자", "확인자", "실사시각", "마감구분",
    "전일마감잔액", "현금이관입금", "현금이관출금", ...DENOMS.map((d) => `${d.label} 수량`),
    "수표장수", "수표금액", "실물시재총액", "장부잔액", "차액", "상태", "차액사유", "최종확정", "메모",
  ];

  const rows = records.map((r) => {
    const real = calcRealCashTotal(r);
    const ledger = r.ledgerAmount === "" ? "" : toNumber(r.ledgerAmount);
    const diff = ledger === "" ? "" : ledger - real;
    return [
      r.date, r.safeCode, r.safeName, r.counterName, r.checkerName, r.physicalCountTime, r.closingDivision,
      toNumber(r.prevDayClosingAmount), toNumber(r.cashTransferIn), toNumber(r.cashTransferOut),
      ...DENOMS.map((d) => toNumber(r[d.key])), toNumber(r.checkCount), toNumber(r.checkAmount),
      real, ledger, diff, deriveStatus(r), r.diffReason, r.finalConfirmed ? "Y" : "N", (r.memo || "").replace(/\n/g, " "),
    ];
  });

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `현금시재_모바일_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    "실사만 완료": "bg-zinc-100 text-zinc-700",
    "장부대사 대기": "bg-amber-100 text-amber-700",
    "일치": "bg-emerald-100 text-emerald-700",
    "과다": "bg-blue-100 text-blue-700",
    "부족": "bg-rose-100 text-rose-700",
    "확인완료": "bg-violet-100 text-violet-700",
  };
  return <Badge className={styles[status] || styles["실사만 완료"]}>{status}</Badge>;
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-white p-4 shadow-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="mt-2 text-lg font-semibold tracking-tight">{value}</div>
    </div>
  );
}

function runSelfTests() {
  const sample = defaultForm();
  sample.bill50000 = "2";
  sample.bill10000 = "3";
  sample.coin500 = "4";
  sample.checkAmount = "100000";
  console.assert(toNumber("1,230") === 1230, "toNumber strips commas");
  console.assert(sanitizeNumericInput("12a3-") === "123", "sanitizeNumericInput keeps digits only");
  console.assert(calcDenomTotal(sample) === 132000, "calcDenomTotal works");
  console.assert(calcRealCashTotal(sample) === 232000, "calcRealCashTotal works");
  console.assert(calcExpectedReference({ ...sample, prevDayClosingAmount: "1000", cashTransferIn: "500", cashTransferOut: "200" }) === 1300, "calcExpectedReference works");
  sample.ledgerAmount = "232000";
  console.assert(deriveStatus(sample) === "일치", "deriveStatus match");
  sample.ledgerAmount = "250000";
  console.assert(deriveStatus(sample) === "과다", "deriveStatus surplus");
  sample.ledgerAmount = "220000";
  console.assert(deriveStatus(sample) === "부족", "deriveStatus shortage");
}

if (typeof window !== "undefined") runSelfTests();

function renderDetailDialog(record: CashRecord) {
  const real = calcRealCashTotal(record);
  const ledger = record.ledgerAmount === "" ? null : toNumber(record.ledgerAmount);
  const diff = ledger === null ? null : ledger - real;

  return (
    <div className="space-y-3 text-sm">
      <div>금고: {record.safeName}</div>
      <div>일자: {record.date}</div>
      <div>실물: {formatWon(real)}</div>
      <div>장부: {ledger === null ? "미입력" : formatWon(ledger)}</div>
      <div>차액: {diff === null ? "대기" : formatWon(diff)}</div>
      <div>메모: {record.memo || "-"}</div>
    </div>
  );
}

export default function Page() {
  const [records, setRecords] = useState<CashRecord[]>([]);
  const [form, setForm] = useState<CashRecord>(defaultForm());
  const [filterSafe, setFilterSafe] = useState("전체");
  const [filterStatus, setFilterStatus] = useState("전체");
  const [keyword, setKeyword] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<CashRecord | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved) as CashRecord[];
      if (Array.isArray(parsed)) setRecords(parsed);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  }, [records]);

  const selectedSafe = useMemo(() => SAFE_MASTER.find((s) => s.code === form.safeCode) || SAFE_MASTER[0], [form.safeCode]);

  useEffect(() => {
    setForm((prev) => ({ ...prev, safeName: selectedSafe.name }));
  }, [selectedSafe]);

  const denomTotal = useMemo(() => calcDenomTotal(form), [form]);
  const realCashTotal = useMemo(() => calcRealCashTotal(form), [form]);
  const expectedReference = useMemo(() => calcExpectedReference(form), [form]);
  const ledgerAmount = form.ledgerAmount === "" ? null : toNumber(form.ledgerAmount);
  const diff = ledgerAmount === null ? null : ledgerAmount - realCashTotal;
  const currentStatus = deriveStatus(form);

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      const q = keyword.trim().toLowerCase();
      const haystack = [record.safeName, record.counterName, record.checkerName, record.memo, record.diffReason].join(" ").toLowerCase();
      return (
        (filterSafe === "전체" || record.safeCode === filterSafe) &&
        (filterStatus === "전체" || deriveStatus(record) === filterStatus) &&
        (!q || haystack.includes(q))
      );
    });
  }, [records, filterSafe, filterStatus, keyword]);

  function updateField(key: string, value: string | boolean) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSafeChange(code: string) {
    const safe = SAFE_MASTER.find((s) => s.code === code) || SAFE_MASTER[0];
    setForm((prev) => ({ ...prev, safeCode: safe.code, safeName: safe.name }));
  }

  function handleSave() {
    const payload: CashRecord = {
      ...form,
      id: form.id || `${Date.now()}`,
      safeCode: selectedSafe.code,
      safeName: selectedSafe.name,
      status: currentStatus,
      savedAt: new Date().toISOString(),
    };

    setRecords((prev) => {
      const exists = prev.some((r) => r.id === payload.id);
      return exists ? prev.map((r) => (r.id === payload.id ? payload : r)) : [payload, ...prev];
    });

    setForm(defaultForm());
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleEdit(record: CashRecord) {
    setForm(record);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleDelete(id: string) {
    setRecords((prev) => prev.filter((r) => r.id !== id));
  }

  function handleResetAll() {
    localStorage.removeItem(STORAGE_KEY);
    setRecords([]);
    setForm(defaultForm());
    setSelectedRecord(null);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-md px-4 pb-24 pt-4 md:max-w-6xl md:px-6">
        <Card className="rounded-3xl border-0 shadow-sm">
          <CardHeader className="pb-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-xl md:text-2xl">
                  <Vault className="h-5 w-5" /> 현금시재 모바일
                </CardTitle>
                <CardDescription className="pt-2 text-sm leading-6">
                  모바일 화면 기준으로 입력 동선을 단순화한 버전입니다.
                </CardDescription>
              </div>
              <Button size="icon" variant="outline" className="shrink-0 rounded-2xl" onClick={() => exportCSV(filteredRecords)}>
                <Download className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="권종합계" value={formatWon(denomTotal)} />
            <StatTile label="실물총액" value={formatWon(realCashTotal)} />
            <StatTile label="참고수치" value={formatWon(expectedReference)} />
            <div className="rounded-2xl border bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">현재 상태</div>
              <div className="mt-2"><StatusBadge status={currentStatus} /></div>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="entry" className="mt-6 space-y-4">
          <TabsList className="grid h-auto w-full grid-cols-3 rounded-2xl bg-white p-1 shadow-sm">
            <TabsTrigger value="entry" className="rounded-xl text-xs md:text-sm">입력</TabsTrigger>
            <TabsTrigger value="records" className="rounded-xl text-xs md:text-sm">조회</TabsTrigger>
            <TabsTrigger value="master" className="rounded-xl text-xs md:text-sm">기준</TabsTrigger>
          </TabsList>

          <TabsContent value="entry" className="space-y-4">
            <Card className="rounded-3xl border-0 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><Plus className="h-4 w-4" /> 실사 입력</CardTitle>
                <CardDescription>한 손으로 입력하기 쉽도록 1열 중심으로 구성했습니다.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2"><Label>일자</Label><Input type="date" value={form.date} onChange={(e) => updateField("date", e.target.value)} /></div>
                  <div className="space-y-2"><Label>금고</Label><Select value={form.safeCode} onValueChange={handleSafeChange}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{SAFE_MASTER.map((s) => <SelectItem key={s.code} value={s.code}>{s.name}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-2"><Label>실사자</Label><Input value={form.counterName} onChange={(e) => updateField("counterName", e.target.value)} /></div>
                  <div className="space-y-2"><Label>확인자</Label><Input value={form.checkerName} onChange={(e) => updateField("checkerName", e.target.value)} /></div>
                  <div className="space-y-2"><Label>실사 시각</Label><Input type="time" value={form.physicalCountTime} onChange={(e) => updateField("physicalCountTime", e.target.value)} /></div>
                  <div className="space-y-2"><Label>마감 구분</Label><Select value={form.closingDivision} onValueChange={(v) => updateField("closingDivision", v)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="당일 마감 전">당일 마감 전</SelectItem><SelectItem value="당일 마감 후">당일 마감 후</SelectItem><SelectItem value="익일 대사 예정">익일 대사 예정</SelectItem></SelectContent></Select></div>
                </div>

                <div className="grid gap-3 rounded-2xl border p-4 md:grid-cols-2">
                  <div className="flex items-center justify-between"><Label>장부 잔액 확정</Label><Switch checked={Boolean(form.ledgerConfirmed)} onCheckedChange={(v) => updateField("ledgerConfirmed", v)} /></div>
                  <div className="flex items-center justify-between"><Label>최종확정</Label><Switch checked={Boolean(form.finalConfirmed)} onCheckedChange={(v) => updateField("finalConfirmed", v)} /></div>
                </div>

                <Separator />

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2"><Label>전일 마감잔액</Label><Input inputMode="numeric" value={form.prevDayClosingAmount} onChange={(e) => updateField("prevDayClosingAmount", sanitizeNumericInput(e.target.value))} /></div>
                  <div className="space-y-2"><Label>현금 이관 입금</Label><Input inputMode="numeric" value={form.cashTransferIn} onChange={(e) => updateField("cashTransferIn", sanitizeNumericInput(e.target.value))} /></div>
                  <div className="space-y-2"><Label>현금 이관 출금</Label><Input inputMode="numeric" value={form.cashTransferOut} onChange={(e) => updateField("cashTransferOut", sanitizeNumericInput(e.target.value))} /></div>
                  <div className="space-y-2"><Label>장부 잔액</Label><Input inputMode="numeric" value={form.ledgerAmount} onChange={(e) => updateField("ledgerAmount", sanitizeNumericInput(e.target.value))} /></div>
                </div>

                <Separator />

                <div>
                  <div className="mb-3 text-sm font-medium">권종별 실물 시재</div>
                  <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
                    {DENOMS.map((d) => (
                      <div key={d.key} className="space-y-2">
                        <Label className="text-xs text-slate-600">{d.label}</Label>
                        <Input inputMode="numeric" value={String(form[d.key] ?? "")} onChange={(e) => updateField(d.key, sanitizeNumericInput(e.target.value))} />
                      </div>
                    ))}
                    <div className="space-y-2"><Label className="text-xs text-slate-600">수표 장수</Label><Input inputMode="numeric" value={form.checkCount} onChange={(e) => updateField("checkCount", sanitizeNumericInput(e.target.value))} /></div>
                    <div className="space-y-2"><Label className="text-xs text-slate-600">수표 금액</Label><Input inputMode="numeric" value={form.checkAmount} onChange={(e) => updateField("checkAmount", sanitizeNumericInput(e.target.value))} /></div>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>차액 사유</Label>
                  <Select value={form.diffReason || "미선택"} onValueChange={(v) => updateField("diffReason", v === "미선택" ? "" : v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="미선택">선택 안 함</SelectItem>
                      {DIFF_REASONS.map((reason) => <SelectItem key={reason} value={reason}>{reason}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>메모</Label>
                  <Textarea rows={4} value={form.memo} onChange={(e) => updateField("memo", e.target.value)} />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Button className="h-12 rounded-2xl" onClick={handleSave}><Save className="mr-2 h-4 w-4" /> 저장</Button>
                  <Button variant="outline" className="h-12 rounded-2xl" onClick={() => setForm(defaultForm())}><RotateCcw className="mr-2 h-4 w-4" /> 초기화</Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="records" className="space-y-4">
            <Card className="rounded-3xl border-0 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg"><Search className="h-4 w-4" /> 기록 조회</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-2"><Label>금고</Label><Select value={filterSafe} onValueChange={setFilterSafe}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="전체">전체</SelectItem>{SAFE_MASTER.map((s) => <SelectItem key={s.code} value={s.code}>{s.name}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-2"><Label>상태</Label><Select value={filterStatus} onValueChange={setFilterStatus}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="전체">전체</SelectItem>{STATUS_OPTIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>
                  <div className="space-y-2"><Label>키워드</Label><Input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="금고명, 실사자, 메모" /></div>
                </div>

                <div className="space-y-3">
                  {filteredRecords.length === 0 ? (
                    <div className="rounded-2xl border bg-white p-6 text-center text-sm text-slate-500">조회된 기록이 없습니다.</div>
                  ) : (
                    filteredRecords.map((record) => {
                      const real = calcRealCashTotal(record);
                      const ledger = record.ledgerAmount === "" ? null : toNumber(record.ledgerAmount);
                      const recordDiff = ledger === null ? null : ledger - real;
                      const status = deriveStatus(record);
                      return (
                        <Card key={record.id} className="rounded-2xl border-0 shadow-sm">
                          <CardContent className="p-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-sm text-slate-500">{record.date}</div>
                                <div className="mt-1 text-lg font-semibold">{record.safeName}</div>
                                <div className="mt-1 text-sm text-slate-600">실사자 {record.counterName || "-"} · 확인자 {record.checkerName || "-"}</div>
                              </div>
                              <StatusBadge status={status} />
                            </div>
                            <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">실물 시재</div><div className="mt-1 font-semibold">{formatWon(real)}</div></div>
                              <div className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">장부 잔액</div><div className="mt-1 font-semibold">{ledger === null ? "미입력" : formatWon(ledger)}</div></div>
                              <div className="col-span-2 rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">차액</div><div className="mt-1 font-semibold">{recordDiff === null ? "대기" : formatWon(recordDiff)}</div></div>
                            </div>
                            <div className="mt-4 grid grid-cols-3 gap-2">
                              <Button size="sm" variant="outline" className="rounded-xl" onClick={() => handleEdit(record)}><Pencil className="mr-1 h-3.5 w-3.5" />수정</Button>
                              <Dialog>
                                <DialogTrigger asChild><Button size="sm" variant="outline" className="rounded-xl" onClick={() => setSelectedRecord(record)}>상세</Button></DialogTrigger>
                                <DialogContent className="max-w-lg rounded-3xl">
                                  <DialogHeader>
                                    <DialogTitle>상세 기록</DialogTitle>
                                    <DialogDescription>{record.date} · {record.safeName}</DialogDescription>
                                  </DialogHeader>
                                  <ScrollArea className="max-h-[70vh] pr-3">{selectedRecord && renderDetailDialog(selectedRecord)}</ScrollArea>
                                </DialogContent>
                              </Dialog>
                              <Button size="sm" variant="outline" className="rounded-xl text-rose-600" onClick={() => handleDelete(record.id)}><Trash2 className="mr-1 h-3.5 w-3.5" />삭제</Button>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="master">
            <Card className="rounded-3xl border-0 shadow-sm">
              <CardHeader>
                <CardTitle>금고 기준 정보</CardTitle>
                <CardDescription>모바일에서는 금고 목록을 단순하게 표시합니다.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {SAFE_MASTER.map((safe) => (
                  <div key={safe.code} className="flex items-center justify-between rounded-2xl border bg-white px-4 py-3">
                    <div>
                      <div className="font-medium">{safe.name}</div>
                      <div className="text-xs text-slate-500">{safe.code}</div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
