import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CreditCard, RotateCcw } from "lucide-react";

import Breadcrumb from "@/components/Breadcrumb/Breadcrumb";
import Button from "@/components/Button/Button";
import { corporateCardApi, useCardNetworks } from "@/pages/expense-management/api/corporateCardApi";
import { CardBudget, CardThumb, CardTransactionsModal, cardFigures, sortIssues } from "./CorporateCardsPage";

const breadcrumbs = (name) => [
  { label: "Expense Management", to: "/expense-management/dashboard" },
  { label: "Corporate Cards", to: "/expense-management/corporate-cards" },
  { label: name || "Card details" },
];

/**
 * One company card on its own page (opened from the View icon of the cards report): card details, credit limit and
 * utilisation, use by cardholder, and every issue with what was spent. Actions stay on the Corporate Cards list.
 */
export default function CorporateCardDetailPage() {
  const { cardId } = useParams();
  const navigate = useNavigate();
  useCardNetworks();
  const [card, setCard] = useState(undefined); // undefined loading, null not found
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  const [spendIssue, setSpendIssue] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    setRows(null);
    Promise.all([corporateCardApi.list(), corporateCardApi.history(cardId).catch(() => [])])
      .then(([cards, history]) => {
        if (!live) return;
        setCard((Array.isArray(cards) ? cards : []).find((c) => String(c.cardId) === String(cardId)) || null);
        setRows(sortIssues(Array.isArray(history) ? history : []));
      })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [cardId, version]);

  const back = () => navigate("/expense-management/corporate-cards");

  return (
    <div className="space-y-3">
      <Breadcrumb items={breadcrumbs(card?.nickname)} />

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-3.5 shadow-sm sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {card ? (
            <CardThumb card={card} />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-[#0A0082]">
              <CreditCard size={20} aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-[#0a174e]">{card?.nickname || "Card details"}</h1>
            <p className="mt-0.5 truncate text-xs text-gray-500">
              {card ? <>{card.issuingBank} · <span className="font-mono">{card.maskedNumber}</span> · credit limit, utilisation by cardholder and every issue</> : "Loading the card…"}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="outline" size="small" onClick={() => setVersion((v) => v + 1)}>
            <RotateCcw size={14} /> Refresh
          </Button>
          <Button type="button" variant="outline" size="small" onClick={back}>
            <ArrowLeft size={14} /> Back to cards
          </Button>
        </div>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        {failed ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">Could not load this card. Try Refresh.</p>
        ) : card === undefined ? (
          <p className="py-8 text-center text-sm text-gray-500">Loading card details…</p>
        ) : card === null ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-gray-300 bg-gray-50/60 px-4 py-8 text-center">
            <CreditCard className="mb-2 h-9 w-9 text-gray-300" aria-hidden="true" />
            <p className="text-sm text-gray-600">This card was not found. It may have been deleted.</p>
          </div>
        ) : (
          <CardBudget card={card} rows={rows} figures={cardFigures(card, rows)} onViewSpend={setSpendIssue} />
        )}
      </section>

      {spendIssue && <CardTransactionsModal issue={spendIssue} onClose={() => setSpendIssue(null)} />}
    </div>
  );
}
