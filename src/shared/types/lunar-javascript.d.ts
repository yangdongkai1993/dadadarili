declare module 'lunar-javascript' {
  export class Solar {
    static fromYmd(year: number, month: number, day: number): Solar
    getLunar(): Lunar
    getFestivals(): string[]
    getOtherFestivals(): string[]
  }

  export class Lunar {
    getMonth(): number
    getDay(): number
    getMonthInChinese(): string
    getDayInChinese(): string
    getYearInGanZhi(): string
    getMonthInGanZhi(): string
    getDayInGanZhi(): string
    getYearShengXiao(): string
    getJieQi(): string
    getFestivals(): string[]
    getOtherFestivals(): string[]
    getDayYi(): string[]
    getDayJi(): string[]
    getDayChongDesc(): string
    getDayChongShengXiao(): string
    getDaySha(): string
    getDayTianShen(): string
    getDayTianShenType(): string
    getDayTianShenLuck(): string
    getZhiXing(): string
    getXiu(): string
    getDayNaYin(): string
    getPengZuGan(): string
    getPengZuZhi(): string
  }

  export class Holiday {
    getName(): string
    isWork(): boolean
  }

  export const HolidayUtil: {
    getHoliday(year: number, month: number, day: number): Holiday | null
  }
}
