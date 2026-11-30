export type WeatherHour = {
  time: number;
  temperature: number;
  feelsLike: number;
  humidity: number;
  rainChance: number | null;
  precipitation: number;
  wind: number;
  gust: number | null;
  uv: number | null;
  code: number;
  daylight: boolean;
  intervalHours?: number;
};
export type WeatherDay = {
  date: string;
  min: number;
  max: number;
  code: number;
  rainChance: number | null;
  precipitation: number;
  wind: number;
  gust: number | null;
  uv: number | null;
  sunrise: number;
  sunset: number;
};
export type WeatherData = {
  provider: "Open-Meteo" | "MET Norway";
  modelUpdatedAt?: string;
  forecastNote?: string;
  attributionUrl: string;
  fetchedAt: string;
  current: Omit<WeatherHour, "rainChance" | "uv"> & {
    rainChance: number | null;
    uv: number | null;
  };
  hourly: WeatherHour[];
  daily: WeatherDay[];
};
export type WeatherAdvice = {
  clothing: string[];
  cautions: string[];
  outdoorWindow: { start: number; end: number } | null;
  outdoorHint: string;
  date: string;
};
