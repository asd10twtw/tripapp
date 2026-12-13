export interface CurrencyOption {
  code: string;
  label: string;
}

export const SUPPORTED_CURRENCIES: ReadonlyArray<CurrencyOption> = [
  { code: 'JPY', label: 'JPY - 日圓' },
  { code: 'KRW', label: 'KRW - 韓元' },
  { code: 'MYR', label: 'MYR - 馬幣' },
  { code: 'THB', label: 'THB - 泰銖' },
  { code: 'SGD', label: 'SGD - 新幣' },
  { code: 'HKD', label: 'HKD - 港幣' },
  { code: 'USD', label: 'USD - 美元' },
  { code: 'GBP', label: 'GBP - 英鎊' },
  { code: 'EUR', label: 'EUR - 歐元' },
  { code: 'VND', label: 'VND - 越南盾' },
  { code: 'CNY', label: 'CNY - 人民幣' },
  { code: 'AUD', label: 'AUD - 澳幣' },
  { code: 'TWD', label: 'TWD - 新台幣' },
];

const LOCATION_CURRENCY_RULES: ReadonlyArray<{ code: string; keywords: ReadonlyArray<string> }> = [
  {
    code: 'JPY',
    keywords: [
      '日本', '東京', '大阪', '沖繩', '熱海', '京都', '北海道', '札幌', '福岡', '名古屋',
      '神戶', '奈良', '橫濱', '箱根', '輕井澤', '仙台', '廣島', '金澤', '河口湖',
      'japan', 'tokyo', 'osaka', 'okinawa', 'atami', 'kyoto', 'hokkaido', 'sapporo', 'fukuoka', 'nagoya',
    ],
  },
  {
    code: 'KRW',
    keywords: [
      '韓國', '南韓', '首爾', '釜山', '仁川', '濟州', '大邱', '水原', '慶州',
      'korea', 'seoul', 'busan', 'incheon', 'jeju', 'daegu',
    ],
  },
  {
    code: 'MYR',
    keywords: [
      '馬來西亞', '檳城', '吉隆坡', '沙巴', '亞庇', '馬六甲', '新山', '蘭卡威', '怡保',
      'malaysia', 'penang', 'kuala lumpur', 'sabah', 'melaka', 'malacca', 'langkawi',
    ],
  },
  {
    code: 'THB',
    keywords: [
      '泰國', '曼谷', '清邁', '普吉', '芭達雅', '華欣', '蘇美島',
      'thailand', 'bangkok', 'chiang mai', 'phuket', 'pattaya',
    ],
  },
  {
    code: 'SGD',
    keywords: ['新加坡', 'singapore'],
  },
  {
    code: 'HKD',
    keywords: ['香港', '澳門', 'hong kong', 'hongkong', 'macau', 'macao'],
  },
  {
    code: 'USD',
    keywords: [
      '美國', '紐約', '洛杉磯', '舊金山', '夏威夷', '關島', '西雅圖', '拉斯維加斯', '波士頓', '芝加哥',
      'usa', 'united states', 'america', 'new york', 'los angeles', 'san francisco', 'hawaii', 'guam', 'seattle',
    ],
  },
  {
    code: 'GBP',
    keywords: [
      '英國', '倫敦', '愛丁堡', '曼徹斯特', '利物浦', '牛津', '劍橋',
      'uk', 'united kingdom', 'britain', 'england', 'london', 'edinburgh', 'manchester',
    ],
  },
  {
    code: 'EUR',
    keywords: [
      '歐洲', '法國', '義大利', '德國', '西班牙', '荷蘭', '奧地利', '比利時', '希臘', '葡萄牙', '愛爾蘭', '芬蘭',
      '巴黎', '羅馬', '米蘭', '威尼斯', '佛羅倫斯', '柏林', '慕尼黑', '法蘭克福', '巴塞隆納', '馬德里', '阿姆斯特丹', '維也納',
      'europe', 'france', 'italy', 'germany', 'spain', 'netherlands', 'austria', 'belgium', 'greece', 'portugal',
      'paris', 'rome', 'milan', 'berlin', 'munich', 'barcelona', 'madrid', 'amsterdam', 'vienna',
    ],
  },
  {
    code: 'VND',
    keywords: [
      '越南', '胡志明', '河內', '峴港', '富國島', '芽莊', '會安', '下龍灣',
      'vietnam', 'ho chi minh', 'hanoi', 'da nang', 'danang', 'phu quoc', 'nha trang',
    ],
  },
  {
    code: 'CNY',
    keywords: [
      '中國', '大陸', '上海', '北京', '深圳', '廣州', '成都', '重慶', '杭州', '廈門', '蘇州', '西安',
      'china', 'shanghai', 'beijing', 'shenzhen', 'guangzhou', 'chengdu', 'hangzhou',
    ],
  },
  {
    code: 'AUD',
    keywords: [
      '澳洲', '澳大利亞', '雪梨', '悉尼', '墨爾本', '布里斯本', '黃金海岸', '伯斯',
      'australia', 'sydney', 'melbourne', 'brisbane', 'gold coast', 'perth',
    ],
  },
  {
    code: 'TWD',
    keywords: [
      '台灣', '臺灣', '台北', '臺北', '新北', '桃園', '新竹', '台中', '臺中', '台南', '臺南',
      '高雄', '屏東', '墾丁', '花蓮', '台東', '臺東', '宜蘭', '澎湖', '金門', '馬祖', '小琉球', '綠島', '蘭嶼',
      'taiwan', 'taipei', 'taichung', 'kaohsiung', 'tainan', 'hualien', 'kenting',
    ],
  },
];

const matchCurrencyInText = (text?: string): string | null => {
  const normalized = (text || '').trim().toLowerCase();
  if (!normalized) return null;

  for (const rule of LOCATION_CURRENCY_RULES) {
    if (rule.keywords.some((kw) => normalized.includes(kw))) {
      return rule.code;
    }
  }
  return null;
};

/**
 * Suggest a default currency based on country / city (and optionally trip name).
 * Returns null if no region matches.
 */
export const suggestCurrencyFromLocation = (
  country?: string,
  city?: string,
  tripName?: string
): string | null => {
  const fromLocation = matchCurrencyInText(`${country || ''} ${city || ''}`);
  if (fromLocation) return fromLocation;
  return matchCurrencyInText(tripName);
};

/**
 * Infer a trip's default currency from country / city / tripName, falling back to TWD.
 */
export const inferTripDefaultCurrency = (
  country?: string,
  city?: string,
  tripName?: string
): string => {
  return suggestCurrencyFromLocation(country, city, tripName) || 'TWD';
};
