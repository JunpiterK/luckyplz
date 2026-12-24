/* 10분 사건부 — 「한 획 도둑」 대사. 데이터만 있다. 모든 글은 ['한국어', 'English'].
   {v} {L} {item} {n} {t} {m} 는 화면 코드가 채운다. 시즌 1 의 답을 흘리는 말은 넣지 않는다. */
(function () {
  'use strict';
  var MYS = typeof window !== 'undefined' ? window.MYS : null, node = typeof module !== 'undefined' && module.exports;
  if (!MYS && !node) return;
  var T = {

    /* 손님의 증언: q 조용 · t 초 · d 쪽 · n 횟수 · f 처음 · l 마지막 */
    say: {
      jg: {
        q: ['아무도 지나가지 않았습니다. 단 한 명도.', 'Nobody passed me. Not one person.'],
        t: ['{v}. 누가 지나갔습니다. 확실합니다.', 'Somebody passed me at {v}. I am certain.']
      },
      eh: {
        q: ['조용했어요. 숨소리 하나 없이.', 'All quiet. Not so much as a breath.'],
        t: ['{v}에 누가 스쳤어요. 세고 있었지.', 'Someone brushed by at {v}. I was counting.']
      },
      yeon: {
        q: ['저요? 아무 일 없었어요! 진짜로!', 'Me? Not a thing! Honest!'],
        t: ['{v}에 누가 지나갔어요! 똑똑히 셌어요!', 'Somebody went past at {v}! I counted!']
      },
      ju: {
        q: ['…제 쪽은 조용했습니다.', '…Quiet on my side.'],
        d: ['{v}으로 누가 지나갔어요. 몇 초인진 몰라요.', 'Someone passed: {v}. Don\'t ask me when.'],
        t: ['이번엔 세고 있었어요. {v}. …떨려서요.', 'This time I counted: {v}. Nerves.']
      },
      chef: {
        q: ['아무도 없었어! 발효 중인 반죽처럼 조용했어!', 'Nobody! Quiet as rising dough!'],
        n: ['누가 {v} 지나갔어. 언제냐고? 몰라!', 'Somebody went by me {v}. When? No idea!'],
        t: ['이번엔 오븐 재듯이 셌어. {v}야!', 'This one I timed like a bake: {v}!']
      },
      cha: {
        q: ['제 쪽은 관객 제로! 파리도 안 왔어요.', 'Zero turnout on my side. Not even a fly.'],
        f: ['첫 손님은 {v}! 그 뒤론 안 봤어요.', 'First visitor at {v}! After that I tuned out.'],
        t: ['이번엔 셌죠. 입장 시간, {v}!', 'I logged every entrance this time: {v}!']
      },
      ch: {
        q: ['감히 내 곁에 온 자는 없었소.', 'No one dared approach me.'],
        l: ['마지막으로 누가 지나간 건 {v}였소.', 'The last time anyone passed me: {v}.'],
        t: ['이번엔 특별히 세어 주었소. {v}.', 'I deigned to count this time: {v}.']
      }
    },

    /* 헛다리를 짚었을 때 증인의 한마디 */
    nope: {
      jg: {
        extra: [['아닙니다. 그때는 아무도 없었습니다.', 'No. Nobody was there at that moment.'], ['그런 통행은 기록에 없습니다.', 'That visit is not in my record.'], ['유령 통행은 접수하지 않습니다.', 'I do not file ghost traffic.']],
        miss: [['누가 지나갔습니다. 빠뜨리셨군요.', 'Someone did pass me. You left them out.'], ['제 기록에 빈칸이 생깁니다.', 'Your line leaves a gap in my record.']]
      },
      eh: {
        extra: [['그땐 바람 한 점 없었는데.', 'There wasn\'t so much as a breeze then.'], ['늙었어도 없는 건 안 느껴요.', 'I\'m old, dear, not imaginative.']],
        miss: [['아니, 분명 누가 지나갔어요.', 'No, dear. Somebody did go by.'], ['그럼 아까 그 옷자락은 뭐람?', 'Then whose sleeve was that?'], ['내 무릎을 누가 치고 갔다니까.', 'Somebody bumped my knee, dear.']]
      },
      yeon: {
        extra: [['어? 그때 제 옆은 비었는데요?', 'Huh? There was nobody by me then!'], ['손님이 한 명 늘었는데요?!', 'Where did the extra visitor come from?!'], ['저 모르는 손님 받았어요?!', 'Did I check in a ghost?!']],
        miss: [['저 분명 느꼈어요! 소름까지!', 'I did feel someone! I got goosebumps!'], ['그럼 제 옆 그분은 유령이에요?!', 'So the one next to me was a ghost?!']]
      },
      ju: {
        extra: [['…거긴 아무도 없었어요.', '…There was nobody there.'], ['…그건 없는 메뉴예요.', '…That\'s not on my menu.'], ['…혹시 취하셨어요?', '…Have you been drinking?']],
        miss: [['…누가 있었어요. 진짜로.', '…Someone was there. Really.'], ['…한 명 빠졌어요. 잔이 하나 남아요.', '…You\'re one short. There\'s a glass left over.']]
      },
      chef: {
        extra: [['없었어! 내 옆은 텅 비었어!', 'No! The space by me was empty!'], ['없는 재료를 넣지 마!', 'Don\'t add ingredients that weren\'t there!']],
        miss: [['지나갔다니까! 내 코가 알아!', 'Somebody passed! My nose knows!'], ['한 명 빠졌어! 간이 안 맞아!', 'You\'re one short! The recipe fails!'], ['내 말이 반죽처럼 들려?!', 'Do I sound half-baked to you?!']]
      },
      cha: {
        extra: [['에이, 그런 등장은 없었어요.', 'No such entrance. I\'d remember.'], ['그 자리는 공석이었는데요?', 'That seat in my house was empty.'], ['와, 대본에 없는 장면!', 'Ooh, that scene\'s not in my script!']],
        miss: [['있었어요! 그 장면 자르면 안 되죠.', 'There was someone! Don\'t cut that scene.'], ['출연자 한 명이 증발했는데요?', 'You\'ve dropped one of the cast.']]
      },
      ch: {
        extra: [['그런 무엄한 자는 없었소.', 'No such impudent person came.'], ['없는 알현을 지어내지 마시오.', 'Do not invent visitors I never received.']],
        miss: [['감히 지나간 자가 있었소.', 'Someone dared to pass. I remember.'], ['내 증언을 빼먹다니. 해고요.', 'You skipped my testimony. You\'re fired.'], ['내 귀를 의심하는 것이오?', 'Do you doubt my ears?']]
      }
    },

    /* 잡혔을 때의 자백 */
    caught: {
      jg: [
        ['분실되기 전에 회수했습니다. 조금 일렀을 뿐.', 'I recovered it before it was lost. I was merely early.'],
        ['1초에 한 칸. 제한 속도는 지켰습니다.', 'One square a second. I did not break the speed limit.'],
        ['불이 켜지기 전에 착석했습니다. 지각은 없습니다.', 'I was seated before the lights returned. I am never late.'],
        ['보험 미가입품이라 혼자 둘 수 없었습니다.', 'It was uninsured. I could not leave it unattended.'],
        ['영수증도 썼습니다. 받는 사람, 본인.', 'I did write a receipt. Received by: myself.'],
        ['정각 착석 예정이었고, 지켰습니다.', 'I was due back in my seat. I was on time.']
      ],
      eh: [
        ['어두우면 내 눈이 제일 밝거든. 미안해라.', 'In the dark I have the best eyes in the room. Sorry.'],
        ['평생 위만 봤더니, 바닥에 좋은 게 많더라.', 'A lifetime looking up. Nobody told me about the floor.'],
        ['이 나이에 1초에 한 칸이면, 박수부터 쳐야지.', 'A square a second at my age. I\'d like some applause first.'],
        ['돌려주려고 했어. 다음 혜성 올 때.', 'I was going to return it. When the comet comes back.'],
        ['저런. 달도 안 보는 줄 알았지.', 'Oh dear. I thought not even the moon was looking.'],
        ['내 나이에 이 정도면 빠르지?', 'Not bad for my age, eh?']
      ],
      yeon: [
        ['맡아 드린 건데요? 아직 아무도 안 맡겼지만!', 'I was logging it as lost property! Just… before it got lost.'],
        ['꼬리표를 달고, 제 주머니에 보관했어요!', 'I tagged it properly! Then I stored it in my pocket!'],
        ['누가 잃어버릴까 봐 제가 먼저 잃어버렸어요!', 'Someone was bound to lose it, so I lost it for them!'],
        ['훔치는 거랑 맡는 거, 헷갈릴 수 있잖아요!', 'Stealing, checking in. They\'re so easy to mix up!'],
        ['그래도 제 의자는 안 틀리고 찾았어요!', 'But I got back to the right chair! That part I nailed!']
      ],
      ju: [
        ['들켰네요. 오늘의 추천은 \'자백 온더록스\'.', 'Caught. Tonight\'s special is a Confession on the rocks.'],
        ['얼음 가지러 갔던 걸로 해 주면 안 돼요…?', 'Could we say I just went for ice…?'],
        ['불 켜져 있으면 부끄러워서 아무것도 못 해요.', 'I\'m too shy to do anything with the lights on.'],
        ['도둑질이라기보단… 가볍게 한 잔 같은 거였어요.', 'It was less a theft and more… a quick one.'],
        ['멋있게 앉았는데. 심장 소리 안 들렸죠?', 'I sat down so smoothly. You didn\'t hear my heart, right?']
      ],
      chef: [
        ['굽는 12분 동안 가만히 있으라는 게 말이 돼?!', 'Twelve minutes of baking! Was I supposed to just sit?!'],
        ['맛만 보려고 집었는데, 못 내려놨어!', 'I only picked it up for a taste! Then I kept it!'],
        ['까치발로 갔어! 수플레 꺼지면 안 되니까!', 'I tiptoed! One heavy step and a soufflé drops!'],
        ['증거 있어?! …그 밀가루 발자국 말고!', 'Proof?! …Apart from the floury footprints!'],
        ['그래, 내가 했다! 대신 케이크는 먹고 가.', 'Fine, it was me! You\'re still staying for cake.']
      ],
      cha: [
        ['기획입니다! 관객 참여형이에요!', 'It\'s part of the show! Audience participation!'],
        ['도난 체험 패키지, 오늘 예약하면 10% 할인!', 'The Heist Experience! Book tonight, ten percent off!'],
        ['훔친 게 아니라 경품 추첨을 미리 한 거예요!', 'Not stolen! I held the raffle early. And I won!'],
        ['반응 괜찮았죠? 그럼 내년에도 갑시다!', 'Good reaction, right? Let\'s book it for next year!'],
        ['제가 범인인 결말은 추가 요금인데요.', 'The ending where I did it costs extra.'],
        ['방금 건… 유찰로 하죠.', 'Let\'s call that one… unsold.']
      ],
      ch: [
        ['훔치다니. 조명 없이 감상한 것이오.', 'Steal? I was admiring it without the lighting.'],
        ['내가 직접 걸었소. 평소엔 사람을 시키는데.', 'I walked there myself. Normally I have people for that.'],
        ['내 호텔에서 내 것 아닌 게 어디 있소?', 'It is my hotel. Name one thing in it that is not mine.'],
        ['수배 사진은 왼쪽 얼굴로, 크게 부탁하오.', 'For the wanted poster, use my good side. Large.'],
        ['훌륭하오, 김… 박… 아무튼 자네. 해고요.', 'Well done, Mr… Whoever you are. You are fired.']
      ]
    },

    /* 봄 (분실물 센터) */
    bom: {
      tut: [
        ['불 꺼진 6초. 케이크가 사라졌어요!', 'Six seconds of dark. The cake is gone!'],
        ['셋 중 하나가 일어나, 케이크 집고 돌아가 앉았어요.', 'One of these three got up, took it, sat back down.'],
        ['한 칸에 1초. “2초” = 2초째에 누가 옆을 지났단 말.', '1 square = 1 second. “2s” = brushed past me at second 2.'],
        ['도둑 말만 가짜. 나머지 말이 다 맞게 걸어 보세요!', 'Only the thief lies. Make everyone else right!'],
        ['수상한 얼굴에서 그어, 케이크 지나, 같은 얼굴로!', 'From a suspect’s face, over the cake, back to that face!']
      ],
      why: ['제 “조용”만 거짓말이었어요! 나머지는 다 맞죠?', 'My “quiet” was the only fib! See? The others all fit.'],
      go: ['물건을 지나, 출발한 자리로 돌아오세요!', 'Cross the item, then return to the seat you started from!'],
      home: ['집었어요! 이제 출발한 자리로 돌아가요.', 'Got it! Now back to the seat you started from.'],
      loot: ['계속 그어요. 물건을 지나야 해요.', 'Keep going. Your line has to cross the item.'],
      far: ['너무 멀어요! 제자리로 돌아올 시간이 없어요. 뒤로 그으면 지워져요.', 'Too far to get home in time! Drag back to undo.'],
      wall: ['가구랑 남의 자리는 못 지나가요. 돌아가야 해요.', 'Furniture and other seats block the way. Go around.'],
      match: ['딱 맞았어요! {who} 말 그대로예요.', 'A match! Just what {who} said.'],
      off: ['빨강! {who} 말이랑 안 맞는 길이에요.', 'Red! That\'s not what {who} said.'],
      first: ['거짓말쟁이가 도둑! 숫자는 누가 옆을 스친 초예요.', 'The liar is the thief. Numbers = when someone passed by.'],
      open: [
        ['사라진 것: {item}. 거짓말쟁이는 하나.', 'Gone: {item}. One liar.'],
        ['{item}, 실종. 발 달린 건 아닐 텐데.', 'Missing: {item}. It didn’t walk off by itself.'],
        ['또예요. 이번엔 {item}.', 'Again. This time: {item}.'],
        ['{item}. 방금까지 있었대요.', '{item}. It was here a second ago.'],
        ['다들 앉아만 있었대요. {item}, 없는데.', 'Everyone “just sat”. So where is {item}?'],
        ['신고 접수. {item}. 범인은 이 안에.', 'Report filed: {item}. The thief’s in here.']
      ],
      empty: ['빈손으로 왔네요? 물건은 집어야죠.', 'Back empty-handed? You forgot the loot.'],
      late: ['그럼 서 있다가 불이 켜져요. 더 짧게!', 'You\'d still be standing when the light comes on. Shorter!'],
      steal: [
        ['오늘 밤 도둑은 당신이에요. 전 못 본 걸로.', 'Tonight you\'re the thief. I saw nothing.'],
        ['손님 한 명으로 변장! 물건 집고 제자리로, 한 획에.', 'Pick a guest to pose as. Walk to the loot and back in one line.'],
        ['누구 옆을 스치면, 그 사람은 기억해요.', 'Brush past someone and they\'ll remember it.'],
        ['이제 거짓말 시간. 뭘 \'느꼈다\'고 할래요?', 'Now the fib. What did you supposedly feel?'],
        ['깔끔해요. 얼굴 본 사람 아무도 없어요.', 'Clean job. Nobody saw your face.'],
        ['보내요. 친구가 잡나 못 잡나 봅시다.', 'Send it. Let\'s see if your friends can catch you.']
      ],
      two: ['이 길이면 용의자가 둘이에요. 살짝 다르게!', 'That walk fits two people. Change it a little.'],
      'new': {
        ju: ['주 씨는 어느 쪽인지만 알아요. 몇 초인지는 몰라요.', 'Ju only knows which side. Not which second.'],
        chef: ['셰프는 몇 번인지만 세요. 언제였는지는 몰라요.', 'The Chef counts how many times. Never when.'],
        cha: ['차 실장은 처음 스친 초만 기억해요.', 'Director Cha only remembers the first time.'],
        ch: ['회장님은 마지막 초만 기억해요. 끝을 좋아하셔서.', 'The Chairman only recalls the last time. He likes the final word.']
      },
      tips: [
        ['얼굴 하나를 고르고, 그 사람이 다녀올 수 있는지 그어 봐요.', 'Pick a face and draw it: could they get there and back in time?'],
        ['의심하는 사람의 말은 빼고 그어요. 지어낸 거라.', 'Testing a suspect? Ignore what they say. They made it up.'],
        ['제일 늦은 초부터 보세요. 돌아갈 시간이 빠듯해요.', 'Check the latest second first. It leaves the least time to get home.'],
        ['갔다 올 시간이 모자란 자리는 바로 지워요.', 'Can\'t reach the loot and get home in time? Rule that guest out.'],
        ['\'조용했다\'가 참이면, 그 옆 네 칸은 못 지나가요.', 'Quiet guest telling the truth? Skip the four squares by them.'],
        ['홀수 초의 도둑은 자기 자리와 다른 색 칸에 있어요.', 'At odd seconds, the thief is on the other colour from home.'],
        ['두 칸 넘게 떨어진 둘이 같은 초면, 하나는 거짓.', 'Same second, seats over two steps apart? One is lying.'],
        ['한 사람 옆을 2초 연달아 지날 수는 없어요.', 'Nobody can be beside the same guest two seconds running.'],
        ['같은 색 칸에 앉은 둘이 홀수 초, 짝수 초로 갈리면 둘 중 하나가 도둑.', 'Two on same-colour squares, one odd, one even? One did it.'],
        ['주 씨가 말한 쪽은 꼭 밟고, 나머지 쪽은 비워요.', 'Walk every side Ju names. Keep off the sides Ju leaves out.']
      ]
    },

    /* 훔친 물건 12 (순서 고정) */
    items: [
      ['회장님의 회중시계', 'the Chairman\'s fob watch'],
      ['연의 만능열쇠', 'Yeon\'s master key'],
      ['차 실장의 반지함', 'Director Cha\'s ring box'],
      ['못 부친 연애편지', 'an unsent love letter'],
      ['아껴 둔 와인 한 병', 'the wine nobody may open'],
      ['남은 케이크 한 조각', 'the last slice of cake'],
      ['셰프의 닭 타이머', 'the Chef\'s chicken timer'],
      ['앙코르곡 마지막 장', 'the encore\'s last page'],
      ['은하의 망원 렌즈', 'Eunha\'s spare lens'],
      ['프런트의 호출 벨', 'the front desk bell'],
      ['분수에서 건진 금화', 'a coin from the fountain'],
      ['회장님 잘 나온 사진', 'the Chairman\'s good photo']
    ],

    /* 방: 로비 · 식당 · 천문대 · 보관소 · 복도 · 연회장 */
    rooms: [
      ['벨벳 로비', 'The Velvet Lobby'],
      ['야식 식당', 'The Midnight Diner'],
      ['옥상 천문대', 'The Rooftop Dome'],
      ['분실물 보관소', 'The Cloakroom'],
      ['삐걱대는 복도', 'The Creaky Corridor'],
      ['새해 연회장', 'The New Year Ballroom']
    ],

    share: {
      back: [
        ['{t} 만에 잡았다. 이번엔 네 차례. 사라진 것: {item}.', 'Caught you in {t}. Your turn. Now missing: {item}.'],
        ['잡았다, {t}. 그래서 나도 하나 훔쳤어: {item}.', 'Got you in {t}. So I took something too: {item}.']
      ],
      steal: [
        ['불 꺼진 {L}초. 사라진 것: {item}. 누굴까?', 'Lights out for {L} seconds. Now missing: {item}. Who did it?'],
        ['내가 한 건 했어. {item}, 단 {L}초. 잡아 봐.', 'I pulled a job. {L} seconds, one prize: {item}. Catch me.'],
        ['거짓말은 딱 하나. {L}초 만에 없어진 것: {item}.', 'One liar. {L} seconds of dark. Missing: {item}.']
      ],
      day: [
        ['오늘의 어둠 {n}호, {t} 만에 끝. 헛다리 {m}번. 너는?', 'Tonight\'s Dark #{n}: done in {t}, misses: {m}. You?'],
        ['{n}호 도둑 셋, {t} 컷. 헛다리 {m}. 이길 수 있어?', 'Three thieves in {t}, misses: {m}. Beat that. (#{n})'],
        ['{n}호 도둑들이 내 시간 {t}, 훔쳐 갔어. 헛다리 {m}번.', 'The #{n} thieves stole {t} of my night. Misses: {m}.']
      ],
      ans: [
        ['잡았다. {t} 걸렸어. 다음엔 더 잘 숨어.', 'Caught you. It took me {t}. Hide better next time.'],
        ['네 짓인 거 다 알아. 자백까지 {t}.', 'I know it was you. Cracked your story in {t}.']
      ]
    }
  };
  if (MYS) MYS.ringText = T;
  if (node) module.exports = T;
})();
