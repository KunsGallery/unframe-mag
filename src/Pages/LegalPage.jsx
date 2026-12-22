import { Fragment } from "react";
import { Link } from "react-router-dom";
import legal from "../data/legal.json";
import "../styles/legal.css";
import { getLang, t } from "../i18n/index.js";

// Emails and the public agencies' sites inside the text become links.
const LINKED = /([\w.-]+@[\w-]+(?:\.[\w-]+)+|(?:www\.|privacy\.|ecrm\.)[\w-]+(?:\.[\w-]+)*\.kr)/;
function Text({ children }) {
  return children.split(LINKED).map((part, index) => index % 2
    ? <a key={index} href={part.includes("@") ? `mailto:${part}` : `https://${part}`}>{part}</a>
    : <Fragment key={index}>{part}</Fragment>);
}

// Explicit roles keep the table readable by screen readers once CSS stacks it on phones.
function LegalTable({ rows: [head, ...rows] }) {
  return <table role="table">
    <thead role="rowgroup"><tr role="row">{head.map((cell) => <th role="columnheader" scope="col" key={cell}>{cell}</th>)}</tr></thead>
    <tbody role="rowgroup">{rows.map((row, index) => <tr role="row" key={index}>{row.map((cell, column) =>
      <td role="cell" data-label={head[column]} key={column}><span><Text>{cell}</Text></span></td>)}</tr>)}</tbody>
  </table>;
}

function Block({ block }) {
  if (block.table) return <LegalTable rows={block.table} />;
  if (!block.list) return <p><Text>{block.text}</Text></p>;
  const List = block.ordered ? "ol" : "ul";
  return <List>{block.list.map((item, index) => <li key={index}>
    {item.label ? <><strong>{item.label}</strong> <Text>{item.text}</Text></> : <Text>{item}</Text>}
  </li>)}</List>;
}

// The Korean text is the binding one, so the English edition shows it with a note.
export default function LegalPage({ doc }) {
  const { title, intro, sections } = legal[doc];
  return <div className="uf-legal">
    <h1>{t(title)}</h1>
    {getLang() !== "ko" && <p className="uf-legal-note">{t("이 문서는 한국어로만 제공합니다.")}</p>}
    <article lang="ko">
      {intro.map((block, index) => <Block block={block} key={index} />)}
      {sections.map((section) => <section key={section.title}>
        <h2>{section.title}</h2>
        {section.blocks.map((block, index) => <Block block={block} key={index} />)}
      </section>)}
    </article>
    <p className="uf-legal-other">{doc === "privacy"
      ? <Link to="/terms">{t("이용약관")}</Link>
      : <Link to="/privacy">{t("개인정보처리방침")}</Link>}</p>
  </div>;
}
