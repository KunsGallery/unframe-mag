import { servePage } from "../lib/pageMeta.js";
import { findPublishedArticle, injectArticleMeta } from "../lib/publishedArticles.js";

const lookup = async (editionNo) => (/^[0-9A-Za-z_-]{1,32}$/.test(editionNo) ? findPublishedArticle(editionNo) : null);

export default (request, context) => servePage(request, context, { lookup, inject: injectArticleMeta });

export const config = { path: "/article/*" };
