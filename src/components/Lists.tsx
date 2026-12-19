"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { formatDate, formatMoney, parseAmount, todayISO } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { GroceryCategory, ListItem, ListKind } from "@/lib/types";
import { ParentHeader } from "./Dashboard";
import { btn, ErrorText, Field, input, Modal, errorMessage } from "./ui";

const LISTS: Record<ListKind, { icon: string; label: string; placeholder: string }> = {
  todo: { icon: "✅", label: "To do", placeholder: "Add a to-do…" },
  groceries: { icon: "🛒", label: "Groceries", placeholder: "Add groceries or weekly buys…" },
  wishlist: { icon: "🎁", label: "Wish list", placeholder: "Add a wish or want…" },
};

/** Grocery categories, in the order they show on the list. Items with none go under "Other". */
const CATEGORIES: { key: GroceryCategory; label: string }[] = [
  { key: "breads", label: "🍞 Breads" },
  { key: "produce", label: "🥗 Fruits and Salads" },
  { key: "dairy", label: "🥛 Milk and Eggs" },
  { key: "frozen", label: "🧊 Frozen Foods" },
  { key: "snacks", label: "🍿 Snacks & Drinks" },
  { key: "clothes", label: "👕 Clothes" },
];

function CategorySelect({ value, onChange, className }: { value: GroceryCategory | ""; onChange: (v: GroceryCategory | "") => void; className?: string }) {
  return (
    <select aria-label="Category" className={className ?? input} value={value} onChange={(e) => onChange(e.target.value as GroceryCategory | "")}>
      <option value="">📦 Other</option>
      {CATEGORIES.map((c) => (
        <option key={c.key} value={c.key}>
          {c.label}
        </option>
      ))}
    </select>
  );
}

/** "Who" on a wish list: a child, a parent, or the whole family. */
type Who = { kind: "child" | "member" | "family"; id: string | null };
const whoKey = (w: Who) => `${w.kind}:${w.id ?? ""}`;
const whoOf = (i: ListItem): Who =>
  i.for_child ? { kind: "child", id: i.for_child } : i.for_member ? { kind: "member", id: i.for_member } : { kind: "family", id: null };

export function Lists() {
  const { listItems = [], listsReady, refresh, session } = useFamily();
  const [tab, setTab] = useState<ListKind>("todo");
  const [editing, setEditing] = useState<ListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const me = session?.user.id ?? null;

  const open = (k: ListKind) => listItems.filter((i) => i.list === k && !i.done);

  async function toggle(item: ListItem) {
    setError(null);
    const { error } = await supabase
      .from("list_items")
      .update(item.done ? { done: false, done_at: null, done_by: null } : { done: true, done_at: new Date().toISOString(), done_by: me })
      .eq("id", item.id);
    if (error) setError(errorMessage(error));
    await refresh();
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <ParentHeader active="lists" />

      {!listsReady ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Run database update <code>supabase/006_lists.sql</code> in Supabase to switch on lists.
        </p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-1 rounded-2xl bg-slate-100 p-1">
            {(Object.keys(LISTS) as ListKind[]).map((k) => {
              const n = open(k).length;
              return (
                <button
                  key={k}
                  onClick={() => setTab(k)}
                  className={`rounded-xl px-2 py-2 text-sm font-semibold transition ${
                    tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {LISTS[k].icon} {LISTS[k].label}
                  {n > 0 && <span className="ml-1 rounded-full bg-indigo-100 px-1.5 text-xs text-indigo-700">{n}</span>}
                </button>
              );
            })}
          </div>

          {tab === "todo" && <TodoList onToggle={toggle} onEdit={setEditing} />}
          {tab === "groceries" && <GroceryList onToggle={toggle} onEdit={setEditing} />}
          {tab === "wishlist" && <WishList onToggle={toggle} onEdit={setEditing} />}
          <ErrorText message={error} />
        </>
      )}

      <Modal open={editing !== null} title={editing ? `Edit ${LISTS[editing.list].label.toLowerCase()} item` : ""} onClose={() => setEditing(null)}>
        {editing && <ItemForm key={editing.id} item={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </main>
  );
}

type ListProps = { onToggle: (i: ListItem) => void; onEdit: (i: ListItem) => void };

// ---------- Adding --------------------------------------------------------------

function QuickAdd({ list, extra, children }: { list: ListKind; extra?: Partial<ListItem>; children?: React.ReactNode }) {
  const { family, refresh } = useFamily();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return;
    // Clear straight away so the next item can be typed while this one saves.
    setTitle("");
    setError(null);
    const { error } = await supabase.from("list_items").insert({ family_id: family!.id, list, title: t, ...extra });
    if (error) {
      setTitle((now) => now || t); // give the text back if nothing new was typed
      return setError(errorMessage(error));
    }
    await refresh();
  }

  return (
    <form onSubmit={add} className="mb-4 rounded-3xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
      <div className="flex gap-2">
        <input className={`${input} flex-1`} maxLength={120} placeholder={LISTS[list].placeholder} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className={`${btn.primary} px-5`} disabled={!title.trim()}>
          Add
        </button>
      </div>
      {children}
      <ErrorText message={error} />
    </form>
  );
}

// ---------- Rows -------------------------------------------------------------------

function Row({ item, sub, right, onToggle, onEdit }: { item: ListItem; sub?: React.ReactNode; right?: React.ReactNode } & ListProps) {
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <button
        onClick={() => onToggle(item)}
        aria-label={item.done ? "Mark as not done" : "Mark as done"}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-sm font-bold transition ${
          item.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white text-transparent hover:border-emerald-400"
        }`}
      >
        ✓
      </button>
      <button onClick={() => onEdit(item)} className="min-w-0 flex-1 text-left">
        <p className={`truncate font-medium ${item.done ? "text-slate-400 line-through" : "text-slate-900"}`}>{item.title}</p>
        {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
      </button>
      {right}
    </li>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">{children}</ul>;
}

function Empty({ text }: { text: string }) {
  return <p className="rounded-3xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-100">{text}</p>;
}

function DoneSection({ items, label, ...props }: { items: ListItem[]; label: string } & ListProps) {
  const [show, setShow] = useState(false);
  if (items.length === 0) return null;
  return (
    <div className="mt-4">
      <button onClick={() => setShow(!show)} className="mb-2 text-sm font-semibold text-slate-500 hover:text-slate-700">
        {show ? "▾" : "▸"} {label} ({items.length})
      </button>
      {show && (
        <Card>
          {items.map((i) => (
            <Row key={i.id} item={i} {...props} />
          ))}
        </Card>
      )}
    </div>
  );
}

const byDoneAt = (a: ListItem, b: ListItem) => (b.done_at ?? "").localeCompare(a.done_at ?? "");

// ---------- To do --------------------------------------------------------------------

function TodoList(props: ListProps) {
  const { listItems = [], memberName, session, events = [] } = useFamily();
  const [mineOnly, setMineOnly] = useState(false);
  const me = session?.user.id;
  const today = todayISO();
  const todos = listItems.filter((i) => i.list === "todo" && (!mineOnly || !i.assigned_to || i.assigned_to === me));
  // Overdue and dated first (soonest first), then undated, newest last.
  const open = todos
    .filter((i) => !i.done)
    .sort((a, b) => (a.due_on ?? "9999").localeCompare(b.due_on ?? "9999") || a.created_at.localeCompare(b.created_at));
  const done = todos.filter((i) => i.done).sort(byDoneAt);

  const dueLabel = (d: string | null) => {
    if (!d) return null;
    if (d < today) return <span className="font-semibold text-rose-600">Overdue · {formatDate(d)}</span>;
    if (d === today) return <span className="font-semibold text-amber-600">Today</span>;
    return <span>Due {formatDate(d)}</span>;
  };

  return (
    <>
      <QuickAdd list="todo" />
      <div className="mb-2 flex gap-2">
        {[false, true].map((m) => (
          <button
            key={String(m)}
            onClick={() => setMineOnly(m)}
            className={`rounded-full px-3 py-1 text-sm font-medium ring-1 ${mineOnly === m ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-600 ring-slate-200"}`}
          >
            {m ? "Mine" : "Everyone"}
          </button>
        ))}
      </div>
      {open.length === 0 ? (
        <Empty text="Nothing to do 🎉" />
      ) : (
        <Card>
          {open.map((i) => {
            const due = dueLabel(i.due_on);
            const who = i.assigned_to ? `👤 ${memberName(i.assigned_to)}` : null;
            const ev = i.event_id ? events.find((e) => e.id === i.event_id) : undefined;
            const bits = [due, who, ev ? `📅 ${ev.title}` : null, i.note].filter(Boolean);
            return (
              <Row
                key={i.id}
                item={i}
                {...props}
                sub={
                  bits.length ? (
                    <>
                      {bits.map((b, n) => (
                        <span key={n}>
                          {n > 0 && " · "}
                          {b}
                        </span>
                      ))}
                    </>
                  ) : undefined
                }
              />
            );
          })}
        </Card>
      )}
      <DoneSection items={done} label="Done" {...props} />
    </>
  );
}

// ---------- Groceries --------------------------------------------------------------

function GroceryList(props: ListProps) {
  const { family, listItems = [], refresh } = useFamily();
  // The dropdown stays on the last category picked, handy for adding several at once.
  const [category, setCategory] = useState<GroceryCategory | "">("");
  const items = listItems.filter((i) => i.list === "groceries");
  const open = items.filter((i) => !i.done);
  const done = items.filter((i) => i.done).sort(byDoneAt);
  const openTitles = new Set(open.map((i) => i.title.toLowerCase()));

  // "Buy again": things bought in the last 30 days that aren't on the list now, most frequent first.
  const counts = new Map<string, { title: string; n: number; category: GroceryCategory | null }>();
  for (const i of done) {
    const k = i.title.toLowerCase();
    if (openTitles.has(k)) continue;
    const prev = counts.get(k);
    counts.set(k, { title: i.title, n: (prev?.n ?? 0) + 1, category: prev?.category ?? i.category ?? null });
  }
  const again = [...counts.values()].sort((a, b) => b.n - a.n).slice(0, 12);

  async function addAgain(a: { title: string; category: GroceryCategory | null }) {
    // Back on the list in the same category as last time.
    await supabase.from("list_items").insert({ family_id: family!.id, list: "groceries", title: a.title, ...(a.category ? { category: a.category } : {}) });
    await refresh();
  }

  const groups = [...CATEGORIES, { key: null, label: "📦 Other" }]
    .map((c) => ({ ...c, items: open.filter((i) => (i.category ?? null) === c.key) }))
    .filter((g) => g.items.length > 0);

  async function clearTicked() {
    if (!confirm(`Remove ${done.length} ticked item${done.length === 1 ? "" : "s"}? (“Buy again” will forget them.)`)) return;
    await supabase.from("list_items").delete().in("id", done.map((i) => i.id));
    await refresh();
  }

  return (
    <>
      <QuickAdd
        list="groceries"
        extra={category ? { category } : undefined}
      >
        <label className="mt-2 flex items-center gap-2 text-sm text-slate-500">
          Category
          <CategorySelect
            value={category}
            onChange={setCategory}
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200"
          />
        </label>
      </QuickAdd>
      {again.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Buy again</p>
          <div className="flex flex-wrap gap-2">
            {again.map((a) => (
              <button
                key={a.title}
                onClick={() => addAgain(a)}
                className="rounded-full bg-white px-3 py-1.5 text-sm text-slate-700 ring-1 ring-slate-200 hover:bg-indigo-50 hover:text-indigo-700"
              >
                ＋ {a.title}
              </button>
            ))}
          </div>
        </div>
      )}
      {open.length === 0 ? (
        <Empty text="The shopping list is empty." />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <section key={g.key ?? "other"}>
              <h3 className="mb-1 px-1 text-sm font-semibold text-slate-700">
                {g.label} <span className="font-normal text-slate-400">({g.items.length})</span>
              </h3>
              <Card>
                {g.items.map((i) => (
                  <Row
                    key={i.id}
                    item={i}
                    {...props}
                    sub={i.note || undefined}
                    right={i.quantity ? <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-sm text-slate-600">{i.quantity}</span> : undefined}
                  />
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
      <DoneSection items={done} label="Got it" {...props} />
      {done.length > 0 && (
        <button onClick={clearTicked} className={`${btn.ghost} mt-2 text-sm`}>
          Clear ticked items
        </button>
      )}
    </>
  );
}

// ---------- Wish list ----------------------------------------------------------------

function useWhoOptions() {
  const { kids = [], members = [], session } = useFamily();
  const options: { who: Who; label: string }[] = [
    ...kids.map((k) => ({ who: { kind: "child", id: k.id } as Who, label: `${k.emoji} ${k.name}` })),
    ...members
      .filter((m) => m.role === "parent")
      .map((m) => ({ who: { kind: "member", id: m.user_id } as Who, label: `👤 ${m.user_id === session?.user.id ? "Me" : m.display_name}` })),
    { who: { kind: "family", id: null }, label: "🏡 Family" },
  ];
  return options;
}

const whoFields = (w: Who) => ({
  for_child: w.kind === "child" ? w.id : null,
  for_member: w.kind === "member" ? w.id : null,
});

function WishList(props: ListProps) {
  const { family, listItems = [] } = useFamily();
  const options = useWhoOptions();
  const [who, setWho] = useState<Who>(options[0].who);
  const items = listItems.filter((i) => i.list === "wishlist");
  const currency = family!.currency;

  return (
    <>
      <QuickAdd list="wishlist" extra={whoFields(who)}>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="self-center text-xs text-slate-500">For:</span>
          {options.map((o) => (
            <button
              key={whoKey(o.who)}
              type="button"
              onClick={() => setWho(o.who)}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
                whoKey(who) === whoKey(o.who) ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-600 ring-slate-200"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </QuickAdd>

      {items.filter((i) => !i.done).length === 0 && <Empty text="No wishes yet. Add birthday ideas, wants and things to save up for." />}

      <div className="space-y-4">
        {options.map((o) => {
          const mine = items.filter((i) => !i.done && whoKey(whoOf(i)) === whoKey(o.who));
          if (mine.length === 0) return null;
          const total = mine.reduce((s, i) => s + (i.price_cents ?? 0), 0);
          return (
            <section key={whoKey(o.who)}>
              <div className="mb-1 flex items-baseline justify-between px-1">
                <h3 className="font-semibold text-slate-800">{o.label}</h3>
                {total > 0 && <span className="text-xs text-slate-500">about {formatMoney(total, currency)}</span>}
              </div>
              <Card>
                {mine.map((i) => (
                  <Row
                    key={i.id}
                    item={i}
                    {...props}
                    sub={i.note || undefined}
                    right={
                      <span className="flex shrink-0 items-center gap-2">
                        {i.price_cents != null && <span className="text-sm font-semibold text-slate-600">{formatMoney(i.price_cents, currency)}</span>}
                        {i.url && (
                          <a href={i.url} target="_blank" rel="noopener noreferrer" className="rounded-lg px-1.5 py-1 hover:bg-slate-100" aria-label="Open link">
                            🔗
                          </a>
                        )}
                      </span>
                    }
                  />
                ))}
              </Card>
            </section>
          );
        })}
      </div>
      <DoneSection items={items.filter((i) => i.done).sort(byDoneAt)} label="Got it 🎉" {...props} />
    </>
  );
}

// ---------- Editing an item --------------------------------------------------------

function ItemForm({ item, onDone }: { item: ListItem; onDone: () => void }) {
  const { family, members = [], refresh, events = [] } = useFamily();
  const options = useWhoOptions();
  const linkedEvent = item.event_id ? events.find((e) => e.id === item.event_id) : undefined;
  const [unlink, setUnlink] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [note, setNote] = useState(item.note ?? "");
  const [quantity, setQuantity] = useState(item.quantity ?? "");
  const [category, setCategory] = useState<GroceryCategory | "">(item.category ?? "");
  const [due, setDue] = useState(item.due_on ?? "");
  const [assignee, setAssignee] = useState(item.assigned_to ?? "");
  const [who, setWho] = useState<Who>(whoOf(item));
  const [price, setPrice] = useState(item.price_cents != null ? (item.price_cents / 100).toFixed(2) : "");
  const [url, setUrl] = useState(item.url ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const link = url.trim();
    if (link && !/^https?:\/\//i.test(link)) return setError("Links must start with http:// or https://");
    if (price.trim() && parseAmount(price) === null) return setError("Price should look like 25 or 19.99");
    setBusy(true);
    setError(null);
    const values: Partial<ListItem> = { title: title.trim(), note: note.trim() || null };
    if (item.list === "todo") Object.assign(values, { due_on: due || null, assigned_to: assignee || null }, unlink ? { event_id: null } : {});
    if (item.list === "groceries") {
      values.quantity = quantity.trim() || null;
      // Only send the category when it changed, so editing still works before update 015.
      if (category !== (item.category ?? "")) values.category = category || null;
    }
    if (item.list === "wishlist") Object.assign(values, whoFields(who), { price_cents: price.trim() ? parseAmount(price) : null, url: link || null });
    const { error } = await supabase.from("list_items").update(values).eq("id", item.id);
    if (error) {
      setError(errorMessage(error));
      setBusy(false);
      return;
    }
    await refresh();
    onDone();
  }

  async function remove() {
    if (!confirm(`Delete “${item.title}”?`)) return;
    await supabase.from("list_items").delete().eq("id", item.id);
    await refresh();
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label={item.list === "todo" ? "To-do" : "Item"}>
        <input className={input} required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      {item.list === "todo" && (
        <>
          <Field label="Due (optional)" hint="To-dos with a due date also show on the calendar.">
            <input className={input} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
          {linkedEvent && (
            <p className="flex items-center justify-between rounded-xl bg-indigo-50 px-3 py-2 text-sm text-indigo-800">
              <span className="truncate">📅 For: {linkedEvent.title}</span>
              <button type="button" onClick={() => setUnlink(!unlink)} className="ml-2 shrink-0 text-xs font-semibold underline">
                {unlink ? "Keep link" : "Unlink"}
              </button>
            </p>
          )}
          <Field label="Who’s doing it">
            <select className={input} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              <option value="">Anyone</option>
              {members
                .filter((m) => m.role === "parent")
                .map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.display_name}
                  </option>
                ))}
            </select>
          </Field>
        </>
      )}

      {item.list === "groceries" && (
        <>
          <Field label="Category">
            <CategorySelect value={category} onChange={setCategory} />
          </Field>
          <Field label="How many / how much (optional)">
            <input className={input} maxLength={30} placeholder="e.g. 2, 1 kg, a big bag" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </Field>
        </>
      )}

      {item.list === "wishlist" && (
        <>
          <Field label="For">
            <div className="flex flex-wrap gap-1.5">
              {options.map((o) => (
                <button
                  key={whoKey(o.who)}
                  type="button"
                  onClick={() => setWho(o.who)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${
                    whoKey(who) === whoKey(o.who) ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-600 ring-slate-200"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </Field>
          <Field label={`Rough price in ${family!.currency} (optional)`}>
            <input className={input} inputMode="decimal" placeholder="0.00" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          <Field label="Link (optional)">
            <input className={input} type="url" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
        </>
      )}

      <Field label="Note (optional)">
        <input className={input} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="button" onClick={remove} className={`${btn.secondary} text-rose-600`}>
          Delete
        </button>
        <button className={`${btn.primary} flex-1`} disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}
