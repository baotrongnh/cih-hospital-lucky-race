import { useState } from 'react'
import {
     BarChart3,
     Gift,
     HelpCircle,
     Maximize,
     Settings2,
     UsersRound,
     Volume2,
     VolumeX,
     X,
} from 'lucide-react'
import type { RaceResult } from '../types'

type WaitingInfoTab = 'leaderboard' | 'prizes' | 'guide' | null

interface WaitingScreenProps {
     soundOn: boolean
     maxRacers: number
     onToggleSound: () => void
     onOpenCrew: () => void
     onOpenSettings: () => void
     onToggleFullscreen: () => void
     onStart: () => void
     results: RaceResult[]
}

export default function WaitingScreen({
     soundOn,
     maxRacers,
     onToggleSound,
     onOpenCrew,
     onOpenSettings,
     onToggleFullscreen,
     onStart,
     results,
}: WaitingScreenProps) {
     const [infoTab, setInfoTab] = useState<WaitingInfoTab>(null)

     return (
          <section className="waiting-screen" aria-label="Màn hình chờ Đường đua may mắn">
               {/* Full-bleed 16:9 cover stage keeps background & racers aligned with no side bars */}
               <div className="waiting-stage">
                    <img
                         className="waiting-bg"
                         src="/assets/waiting/bg-plate.jpg"
                         alt="Đường đua may mắn - Bệnh viện Quốc tế City"
                         draggable={false}
                    />

                    <p className="waiting-slogan">Chung một hành trình · Vững bước tương lai</p>

                    {/* 1. Bác sĩ (Xe xanh dương - Trái) */}
                    <div className="waiting-racer racer-doctor">
                         <span className="waiting-shadow shadow-doctor" aria-hidden="true" />
                         <img
                              className="waiting-racer-img anim-doctor"
                              src="/assets/waiting/doctor.png"
                              alt="Bác sĩ lái xe kart xanh dương"
                              draggable={false}
                         />
                    </div>

                    {/* 2. Y tá (Xe hồng - Giữa trái) */}
                    <div className="waiting-racer racer-nurse">
                         <span className="waiting-shadow shadow-nurse" aria-hidden="true" />
                         <img
                              className="waiting-racer-img anim-nurse"
                              src="/assets/waiting/nurse.png"
                              alt="Y tá lái xe kart hồng"
                              draggable={false}
                         />
                    </div>

                    {/* 3. Xe cứu thương Chibi (Giữa) */}
                    <div className="waiting-racer racer-ambulance">
                         <span className="waiting-shadow shadow-ambulance" aria-hidden="true" />
                         <div className="waiting-racer-inner anim-ambulance">
                              <img
                                   className="waiting-racer-img"
                                   src="/assets/waiting/ambulance.png"
                                   alt="Xe cứu thương Chibi"
                                   draggable={false}
                              />
                              <span className="ambulance-siren siren-red" aria-hidden="true" />
                              <span className="ambulance-siren siren-blue" aria-hidden="true" />
                         </div>
                    </div>

                    {/* 4. Xe kim tiêm phản lực (Giữa phải) */}
                    <div className="waiting-racer racer-syringe">
                         <span className="waiting-shadow shadow-syringe" aria-hidden="true" />
                         <div className="waiting-racer-inner anim-syringe">
                              <span className="syringe-flame" aria-hidden="true" />
                              <img
                                   className="waiting-racer-img"
                                   src="/assets/waiting/syringe.png"
                                   alt="Xe kim tiêm phản lực"
                                   draggable={false}
                              />
                         </div>
                    </div>

                    {/* 5. Nhân viên y tế (Xe xanh lá - Phải) */}
                    <div className="waiting-racer racer-staff">
                         <span className="waiting-shadow shadow-staff" aria-hidden="true" />
                         <img
                              className="waiting-racer-img anim-staff"
                              src="/assets/waiting/staff.png"
                              alt="Nhân viên y tế lái xe kart xanh lá"
                              draggable={false}
                         />
                    </div>
               </div>

               {/* Top-left curved brand banner with new transparent logo */}
               <div className="waiting-brand-banner">
                    <div className="waiting-brand-logo-box">
                         <img
                              src="/assets/logo.png"
                              alt="Logo Bệnh viện Quốc tế City"
                              draggable={false}
                         />
                    </div>
                    <div className="waiting-brand-copy">
                         <strong>Đường đua may mắn</strong>
                         <small>Đơn nguyên Thẩm mỹ <br/> & Y học tái tạo - Gây mê - hồi sức</small>
                    </div>
                    <span className="waiting-brand-flag" aria-hidden="true">
                         <svg viewBox="0 0 88 52" fill="none">
                              <path d="M4 44L14 10C30 4 50 18 82 6L74 36C48 46 28 32 4 44Z" fill="#FFFFFF" fillOpacity="0.9" />
                              <path d="M14 10C22 7 30 9 37 11L34 21C27 19 19 17 11 20L14 10Z" fill="#173A72" />
                              <path d="M51 12C61 12 71 10 82 6L79 16C69 20 59 22 49 22L51 12Z" fill="#173A72" />
                              <path d="M34 21C41 22 47 22 52 21L49 31C44 32 38 32 31 30L34 21Z" fill="#173A72" />
                              <path d="M8 31C16 28 24 29 31 30L28 39C20 38 12 38 4 44L8 31Z" fill="#173A72" />
                              <path d="M65 21C71 19 75 18 79 16L74 36C70 37 66 38 61 38L65 21Z" fill="#173A72" fillOpacity="0.35" />
                         </svg>
                    </span>
               </div>

               {/* Top-right action controls */}
               <div className="waiting-topbar-actions">
                    <button
                         type="button"
                         className="waiting-icon-btn"
                         title={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
                         aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
                         onClick={onToggleSound}
                    >
                         {soundOn ? <Volume2 size={21} /> : <VolumeX size={21} />}
                         {!soundOn && <span className="waiting-muted-dot" aria-hidden="true" />}
                    </button>
                    <button
                         type="button"
                         className="waiting-icon-btn"
                         title="Quản lý tay đua"
                         aria-label="Quản lý tay đua"
                         onClick={onOpenCrew}
                    >
                         <UsersRound size={21} />
                    </button>
                    <button
                         type="button"
                         className="waiting-icon-btn"
                         title="Settings"
                         aria-label="Open settings"
                         onClick={onOpenSettings}
                    >
                         <Settings2 size={21} />
                    </button>
                    <button
                         type="button"
                         className="waiting-icon-btn"
                         title="Toàn màn hình"
                         aria-label="Bật hoặc tắt toàn màn hình"
                         onClick={onToggleFullscreen}
                    >
                         <Maximize size={20} />
                    </button>
               </div>

               {/* Nút BẮT ĐẦU anchored cleanly above the bottom bar on every aspect ratio */}
               <div className="waiting-start-wrap">
                    <button
                         type="button"
                         className="waiting-start-btn"
                         onClick={onStart}
                         aria-label="Bắt đầu vào đường đua"
                    >
                         <span className="waiting-start-flag" aria-hidden="true">
                              <svg viewBox="0 0 36 30" fill="none">
                                   <path d="M5 27L10 5" stroke="#132544" strokeWidth="2.8" strokeLinecap="round" />
                                   <path
                                        d="M10 6C14 4 19 8 24 6C27 5 30 6 32 7L29 19C26 18 23 17 20 18C15 20 11 16 7 18L10 6Z"
                                        fill="#FFFFFF"
                                        stroke="#132544"
                                        strokeWidth="1.6"
                                   />
                                   <path d="M10 6L15 5.8L14 11.5L8.8 11.7Z" fill="#132544" />
                                   <path d="M19.5 6.4L24.5 6L23.2 11.8L18.4 12.1Z" fill="#132544" />
                                   <path d="M14 11.5L18.4 12.1L17.2 17.8L12.8 17.3Z" fill="#132544" />
                                   <path d="M23.2 11.8L29.6 12.2L28.5 18L22.2 17.6Z" fill="#132544" />
                              </svg>
                         </span>
                         <strong>BẮT ĐẦU</strong>
                    </button>
                    <span className="waiting-hand-cursor" aria-hidden="true">
                         <svg viewBox="0 0 36 42" fill="none">
                              <path
                                   d="M13 4C11.3 4 10 5.3 10 7V19.6L7.6 17.2C6.3 15.9 4.2 15.9 2.9 17.2C1.6 18.5 1.6 20.6 2.9 21.9L11.8 31.8C13.7 33.9 16.4 35 19.2 35H24.5C29.2 35 33 31.2 33 26.5V16.8C33 15.1 31.7 13.8 30 13.8C29.1 13.8 28.2 14.2 27.7 14.9C27.2 13.5 25.9 12.6 24.4 12.6C23.4 12.6 22.5 13 21.9 13.7C21.4 12.4 20.1 11.5 18.7 11.5C17.6 11.5 16.7 12 16 12.8V7C16 5.3 14.7 4 13 4Z"
                                   fill="#FFFFFF"
                                   stroke="#142B52"
                                   strokeWidth="2.4"
                                   strokeLinejoin="round"
                              />
                         </svg>
                    </span>
               </div>

               {/* Bottom pill buttons */}
               <div className="waiting-bottom-bar" role="group" aria-label="Thông tin cuộc đua">
                    <button
                         type="button"
                         className="waiting-pill-btn"
                         onClick={() => setInfoTab('leaderboard')}
                    >
                         <BarChart3 size={17} className="pill-icon-amber" aria-hidden="true" />
                         <span>BẢNG XẾP HẠNG</span>
                    </button>
                    <button
                         type="button"
                         className="waiting-pill-btn"
                         onClick={() => setInfoTab('prizes')}
                    >
                         <Gift size={17} className="pill-icon-coral" aria-hidden="true" />
                         <span>QUÀ TẶNG</span>
                    </button>
                    <button
                         type="button"
                         className="waiting-pill-btn"
                         onClick={() => setInfoTab('guide')}
                    >
                         <HelpCircle size={17} className="pill-icon-sky" aria-hidden="true" />
                         <span>HƯỚNG DẪN</span>
                    </button>
               </div>

               {infoTab && (
                    <div
                         className="waiting-info-backdrop"
                         role="presentation"
                         onMouseDown={(event) => {
                              if (event.target === event.currentTarget) setInfoTab(null)
                         }}
                    >
                         <div className="waiting-info-card" role="dialog" aria-modal="true">
                              <div className="waiting-info-head">
                                   <h3>
                                        {infoTab === 'leaderboard'
                                             ? 'Bảng xếp hạng'
                                             : infoTab === 'prizes'
                                                  ? 'Cơ cấu giải thưởng'
                                                  : 'Hướng dẫn tham gia'}
                                   </h3>
                                   <button type="button" onClick={() => setInfoTab(null)} aria-label="Đóng">
                                        <X size={16} />
                                   </button>
                              </div>
                              {infoTab === 'leaderboard' && (
                                   results.length > 0 ? (
                                        <ol className="waiting-info-list">
                                             {results.slice(0, 10).map((item) => (
                                                  <li key={item.id}>
                                                       <strong>#{item.place}</strong>
                                                       <span>{item.name}</span>
                                                  </li>
                                             ))}
                                        </ol>
                                   ) : (
                                        <p className="waiting-info-text">
                                             Chưa có kết quả lượt đua nào. Hãy nhấn <strong>BẮT ĐẦU</strong> để vào đường đua!
                                        </p>
                                   )
                              )}
                              {infoTab === 'prizes' && (
                                   <p className="waiting-info-text">
                                        <strong>Giải nhất:</strong> 5.000.000đ cùng nhiều phần quà hấp dẫn dành cho các tay đua về đích đầu tiên!
                                   </p>
                              )}
                              {infoTab === 'guide' && (
                                   <ul className="waiting-info-bullets">
                                        <li>Tối đa {maxRacers} mã số có thể tranh tài cùng lúc trên đường đua.</li>
                                        <li>Các tay đua bứt tốc, vượt mặt liên tục cho tới vạch đích.</li>
                                        <li>Cập nhật Top dẫn đầu trực tiếp và công bố người chiến thắng ngay khi về đích.</li>
                                   </ul>
                              )}
                         </div>
                    </div>
               )}
          </section>
     )
}
