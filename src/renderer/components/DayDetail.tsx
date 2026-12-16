import type { DayInfo } from '../utils/lunar'

interface DayDetailProps {
  info: DayInfo
  isToday: boolean
}

export default function DayDetail({ info, isToday }: DayDetailProps): JSX.Element {
  const festivals = [...info.mainFestivals, ...info.otherFestivals]
  return (
    <aside className="day-detail">
      <div className="detail-hero">
        <div className="detail-solar">
          <span className="detail-day">{info.d}</span>
          <div className="detail-date">
            <div className="detail-ym">
              {info.y}年{info.m}月 · {info.weekText}
            </div>
            <div className="detail-lunar">
              农历{info.lunarText} · {info.ganzhiYear}年 属{info.shengXiao}
            </div>
          </div>
          {isToday ? <span className="today-chip">今天</span> : null}
        </div>
        <div className="detail-tags">
          {info.holiday ? (
            <span className={`tag ${info.holiday.type === 'rest' ? 'tag-rest' : 'tag-work'}`}>
              {info.holiday.name} · {info.holiday.type === 'rest' ? '休' : '班'}
            </span>
          ) : null}
          {info.jieQi ? <span className="tag tag-jieqi">{info.jieQi}</span> : null}
          {festivals.map((festival) => (
            <span key={festival} className="tag tag-festival">
              {festival}
            </span>
          ))}
        </div>
      </div>

      <div className="detail-yiji">
        <div className="yiji-row">
          <span className="yiji-badge yi">宜</span>
          <div className="yiji-items">
            {info.yi.length > 0 ? (
              info.yi.map((item) => (
                <span key={item} className="yiji-item">
                  {item}
                </span>
              ))
            ) : (
              <span className="yiji-empty">无</span>
            )}
          </div>
        </div>
        <div className="yiji-row">
          <span className="yiji-badge ji">忌</span>
          <div className="yiji-items">
            {info.ji.length > 0 ? (
              info.ji.map((item) => (
                <span key={item} className="yiji-item">
                  {item}
                </span>
              ))
            ) : (
              <span className="yiji-empty">无</span>
            )}
          </div>
        </div>
      </div>

      <div className="detail-almanac">
        <h3>黄历信息</h3>
        <dl>
          <div>
            <dt>农历</dt>
            <dd>{info.lunarText}</dd>
          </div>
          <div>
            <dt>干支</dt>
            <dd>
              {info.ganzhiYear}年 {info.ganzhiMonth}月 {info.ganzhiDay}日
            </dd>
          </div>
          <div>
            <dt>冲煞</dt>
            <dd>
              冲{info.chongShengXiao} 煞{info.sha}
            </dd>
          </div>
          <div>
            <dt>值神</dt>
            <dd>
              {info.tianShen}（{info.tianShenType} · {info.tianShenLuck}）
            </dd>
          </div>
          <div>
            <dt>建除</dt>
            <dd>{info.zhiXing}日</dd>
          </div>
          <div>
            <dt>星宿</dt>
            <dd>{info.xiu}宿</dd>
          </div>
          <div>
            <dt>纳音</dt>
            <dd>{info.naYin}</dd>
          </div>
          <div>
            <dt>彭祖百忌</dt>
            <dd>{info.pengZu}</dd>
          </div>
        </dl>
      </div>
      <div className="detail-footnote">日历数据离线生成，节假日/调休可在设置中联网更新，以官方公布为准</div>
    </aside>
  )
}
