// 从飞书多维表格读取经营效率指标（ROI（仅ads））。
//
// 底表：x项目核心数据同步 → 独立站3国-黑五（tblYFcPdlBMQlQT5）
// 结构：一张表按「国家」+「日期」分行，指标列是「ROI（仅ads）」。
// 注意：表里有大量未来日期的空行（如 2027-12-31），且当天行常常先插入、值后回填，
// 所以按「国家 + 日期 < 明天」过滤、日期倒序，取第一条非空值。

const BASE_TOKEN = "GEsVbDYCNaVAyRsTwqPcBwIfnLc";
const TABLE_ID = "tblYFcPdlBMQlQT5";
const METRIC_FIELD = "ROI（仅ads）";

// market → 国家列取值（注意是「欧洲」不是「欧盟」）
const COUNTRY_BY_MARKET = {
  US: "美国",
  JP: "日本",
  EU: "欧洲",
};

let cachedToken = null;

async function getTenantToken() {
  if (cachedToken) return cachedToken;
  const appId = process.env.FEISHU_APP_ID;
  const appSecret = process.env.FEISHU_APP_SECRET;
  if (!appId || !appSecret) throw new Error("FEISHU_APP_ID / FEISHU_APP_SECRET 未配置");

  const response = await fetch("https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
  });
  const body = await response.json();
  if (body.code !== 0 || !body.tenant_access_token) {
    throw new Error(`获取 tenant_access_token 失败: ${body.code} ${body.msg}`);
  }
  cachedToken = body.tenant_access_token;
  return cachedToken;
}

/**
 * 读取某个市场的最新 ROI（仅ads）。
 * @returns {Promise<{label: string, value: number, date: string} | null>} 失败或没数据时返回 null
 */
export async function fetchEfficiency(market) {
  const country = COUNTRY_BY_MARKET[market];
  if (!country) return null;

  const token = await getTenantToken();
  const params = new URLSearchParams();
  params.append("field_id", "国家");
  params.append("field_id", "日期");
  params.append("field_id", METRIC_FIELD);
  params.append("filter", JSON.stringify({
    logic: "and",
    conditions: [
      ["国家", "==", country],
      // datetime 字段只支持 == / > / < / empty / non_empty
      ["日期", "<", "Tomorrow"],
    ],
  }));
  params.append("sort", JSON.stringify([{ field: "日期", desc: true }]));
  params.append("limit", "7");

  const url = `https://open.feishu.cn/open-apis/base/v3/bases/${BASE_TOKEN}/tables/${TABLE_ID}/records?${params}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const body = await response.json();
  if (body.code !== 0) throw new Error(`读取底表失败: ${body.code} ${body.msg}`);

  // 列式返回：[国家(数组), 日期, 指标]
  const rows = body.data?.data || [];
  const hit = rows.find((row) => row[2] !== null && row[2] !== undefined && row[2] !== "");
  if (!hit) return null;

  const value = Number(hit[2]);
  if (!Number.isFinite(value)) return null;

  return {
    label: `${country} ROI（仅ads）`,
    value,
    date: String(hit[1] || "").slice(0, 10),
  };
}
