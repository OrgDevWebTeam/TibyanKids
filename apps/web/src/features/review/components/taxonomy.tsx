import { useState } from "react";
import { Dialog } from "@tibyan/ui";
import { apiRequest } from "@/shared/api/client";
import { useI18n } from "@/shared/i18n/locale-data";
import { formatNumber } from "@/shared/i18n/format";
import { ageLabel, levelsOf } from "@/features/content/utils/content-list";
import { PencilIcon, SearchIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { Records } from "./moderation-list";
import { useList, usePages, Select, field, button, link, chip, sub } from "./controls";
import { type Rule, type Live, type Data, Toggle, MappingRules } from "./taxonomy-rules";
import { Editor, TagsEditor } from "./taxonomy-editor";

// Taxonomy: every piece of live content with its tags, and its switch. Deactivated content stays
// published but no child gets it (PATCH /content/:id/visibility). Beside the list, the mapping rules
// of the chosen content's competency: which age bands and levels may carry it.

export function Taxonomy() {
  const { data, reload, t, placeholder, token } = useList<Data>("taxonomy");
  const { locale } = useI18n();
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [state, setState] = useState("");
  const [chosen, choose] = useState<string>();
  const [editing, setEditing] = useState<Rule>();
  const [tagging, setTagging] = useState<Live>();
  const [turning, setTurning] = useState<Live>();
  const [message, setMessage] = useState("");
  const words = search.trim().toLowerCase();
  const titleOf = (item: Live) =>
    locale === "ar" ? (item.title.ar ?? item.title.en) : item.title.en;
  const rows = data?.content.filter(
    (item) =>
      (!type || item.type === type) &&
      (!state || item.active === (state === "active")) &&
      [item.title.en, item.title.ar ?? "", item.code ?? ""].some((text) =>
        text.toLowerCase().includes(words),
      ),
  );
  const pages = usePages(rows, [search, type, state].join("|"));
  const selected = data?.content.find((item) => item.id === chosen) ?? pages.shown[0];
  const rule = data?.entries.find((entry) => selected?.competencies.includes(entry._id));

  async function turn(item: Live, active: boolean) {
    const result = await apiRequest("/api/v1/content/" + item.id + "/visibility", {
      token,
      method: "PATCH",
      body: { active },
    });
    setTurning(undefined);
    setMessage(
      result.ok
        ? (active ? t.activated : t.deactivatedNotice).replace("{title}", titleOf(item))
        : t.conflict,
    );
    reload();
  }

  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{t.taxonomy}</h1>
        <p className="text-sm text-ink-muted">{t.taxonomyIntro}</p>
      </header>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 gap-4">
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <label className="min-w-0 text-sm font-bold">
              {t.lookup}
              <span className="relative mt-1 block">
                <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  placeholder={t.nameOrCode}
                  className={field + " ps-9"}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </span>
            </label>
            <Select
              title={t.type}
              options={[...new Set(data?.content.map((item) => item.type))]}
              value={type}
              change={setType}
              allLabel={t.allTypes}
            />
            <Select
              title={t.state}
              options={["active", "deactivated"]}
              value={state}
              change={setState}
              allLabel={t.allStatuses}
            />
          </div>
          {message && (
            <p role="status" className="rounded-control bg-secondary px-4 py-3 text-on-secondary">
              {message}
            </p>
          )}
          {placeholder}
          {data && (
            <Records
              headers={[
                t.contentLabel,
                t.type,
                t.domain,
                t.ageBandsLabel,
                t.levelsLabel,
                t.state,
                "",
              ]}
              data={pages.pager}
              size={pages.size}
              change={pages.change}
              active={!!(search || type || state)}
              clear={() => {
                setSearch("");
                setType("");
                setState("");
              }}
              empty={t.liveEmpty}
              hint={t.liveHint}
            >
              {pages.shown.map((item) => (
                <tr
                  key={item.id}
                  aria-selected={item.id === selected?.id}
                  onClick={() => choose(item.id)}
                  className={
                    "cursor-pointer aria-selected:bg-secondary/60 " +
                    (item.active ? "" : "text-ink-muted")
                  }
                >
                  <td className="max-w-72 [overflow-wrap:anywhere]">
                    <bdi className="font-bold">{titleOf(item)}</bdi>
                    <span className={sub}>
                      {[item.code, t.usedBy.replace("{count}", formatNumber(locale, item.used))]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td>
                    <span className={chip}>{t[item.type]}</span>
                  </td>
                  <td>{item.domain ? t[item.domain] : t.familyTask}</td>
                  <td className="whitespace-nowrap">
                    <bdi>{item.ageBands.map((band) => ageLabel(band, locale)).join(", ")}</bdi>
                  </td>
                  <td>
                    {levelsOf(item)
                      .map((level) => t[level])
                      .join(", ") || t.allLevels}
                  </td>
                  <td>
                    <span className="flex items-center gap-3">
                      <Toggle
                        on={item.active}
                        label={t.showFor.replace("{title}", titleOf(item))}
                        onChange={(on) => (on ? void turn(item, true) : setTurning(item))}
                      />
                      <span className="font-bold">{item.active ? t.active : t.deactivated}</span>
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={t.editTags.replace("{title}", titleOf(item))}
                      title={t.editTags.replace("{title}", titleOf(item))}
                      onClick={(event) => {
                        event.stopPropagation();
                        choose(item.id);
                        setTagging(item);
                      }}
                      className={
                        "grid size-10 place-items-center rounded-control text-ink-muted hover:bg-secondary hover:text-primary disabled:opacity-30 " +
                        FOCUS_RING
                      }
                    >
                      <PencilIcon className="size-5" />
                    </button>
                  </td>
                </tr>
              ))}
            </Records>
          )}
        </div>
        {data && selected && (
          <MappingRules
            rule={rule}
            ageBands={data.ageBands}
            title={titleOf(selected)}
            onEdit={rule ? () => setEditing(rule) : undefined}
          />
        )}
      </div>
      {turning && (
        <Dialog
          open
          title={t.deactivateTitle.replace("{title}", titleOf(turning))}
          closeLabel={t.cancel}
          onClose={() => setTurning(undefined)}
          actions={
            <>
              <button className={link} onClick={() => setTurning(undefined)}>
                {t.cancel}
              </button>
              <button className={button} onClick={() => void turn(turning, false)}>
                {t.deactivate}
              </button>
            </>
          }
        >
          <p>{t.deactivateBody}</p>
        </Dialog>
      )}
      {tagging && data && (
        <TagsEditor
          item={tagging}
          title={titleOf(tagging)}
          rules={data.entries.filter((entry) => tagging.competencies.includes(entry._id))}
          ageBands={data.ageBands}
          token={token}
          close={() => setTagging(undefined)}
          done={() => {
            setMessage(t.tagsSaved.replace("{title}", titleOf(tagging)));
            setTagging(undefined);
            reload();
          }}
        />
      )}
      {editing && data && (
        <Editor
          entry={editing}
          toggle={false}
          data={data}
          token={token}
          close={() => setEditing(undefined)}
          done={() => {
            setEditing(undefined);
            setMessage(t.saved);
            reload();
          }}
        />
      )}
    </>
  );
}
