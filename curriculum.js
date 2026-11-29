/* Complete 12-chapter curriculum (ch01-ch06 here, ch07-ch12 in curriculum-part2.js)
   aligned with 三峡大学《架空输电线路设计》(73 numbered sections). */
(function () {
  'use strict';

  const RIDGE = [
    [0, 0], [12, 0.4], [30, 2.7], [50, 8], [68, 4.4], [83, 1.4],
    [100, 0], [119, -1.2], [137, -1.5], [157, -0.3], [179, 1.2], [200, 0]
  ];

  const SAG_MODEL = {
    L: 200,
    H0: 30,
    w: 12,
    H: 15000,
    sag(x) {
      return (this.w * x * (this.L - x)) / (2 * this.H);
    },
    chord(x, unequal = false) {
      return this.H0 + (unequal ? 10 * x / this.L : 0);
    },
    wire(x, unequal = false) {
      return this.chord(x, unequal) - this.sag(x);
    },
    ground(x, terrain) {
      if (terrain === 'flat') return 0;
      const pos = Math.max(0, Math.min(200, terrain === 'other' ? 200 - x : x));
      for (let i = 1; i < RIDGE.length; i++) {
        const [end, b] = RIDGE[i];
        if (pos <= end) {
          const [start, a] = RIDGE[i - 1];
          return a + ((b - a) * (pos - start)) / (end - start);
        }
      }
      return RIDGE[RIDGE.length - 1][1];
    }
  };
  window.SAG_MODEL = SAG_MODEL;

  // GB 50545—2010, Table 7.0.9-1, 220 kV at elevations up to 1000 m.
  // The swing angles are classroom assumptions, independent of the tabulated gaps.
  window.TOWER_CLEARANCE_CASES = {
    power: { label: '工频电压', radius: 0.55, angle: 30 },
    switching: { label: '操作过电压', radius: 1.45, angle: 15 },
    lightning: { label: '雷电过电压', radius: 1.90, angle: 8 }
  };

  // Specific loads in N/(m·mm²). Cylindrical ice with 10 mm radial thickness.
  const iceSpecificWeight = 900 * 9.81 * Math.PI * 0.010 * (0.02682 + 0.010) / 425.24;
  const STATE_PRESETS = {
    cold: {
      id: 'cold',
      label: '最低温 -20℃',
      short: '最低温',
      temp: -20,
      windSpeed: 0,
      iceMm: 0,
      g: 0.031,
      note: '严寒无风无冰时导线收缩，应力显著升高，常见于控制气象条件判定。'
    },
    avg: {
      id: 'avg',
      label: '年平均 15℃',
      short: '年平均',
      temp: 15,
      windSpeed: 0,
      iceMm: 0,
      g: 0.031,
      note: '年平均气温工况用于校核防振设计上限应力，防止微风振动疲劳。'
    },
    wind: {
      id: 'wind',
      label: '最大风 27 m/s',
      short: '最大风',
      temp: -5,
      windSpeed: 27,
      iceMm: 0,
      g: 0.049,
      note: '本例合成弧垂按竖向和横风方向分解。串偏角取 30° 作示意；实际串偏角还取决于相邻档传来的荷载、串重和串的风荷载。'
    },
    ice: {
      id: 'ice',
      label: '无风覆冰 10 mm',
      short: '覆冰',
      temp: -5,
      windSpeed: 0,
      iceMm: 10,
      g: 0.031 + iceSpecificWeight,
      note: '本例取无风，10 mm 为径向冰厚。冰壳截面积乘冰密度和重力加速度，再除以导线计算截面，即为新增竖向比载。'
    },
    hot: {
      id: 'hot',
      label: '最高温 +40℃',
      short: '最高温',
      temp: 40,
      windSpeed: 0,
      iceMm: 0,
      g: 0.031,
      note: '高温无风时水平应力降低，竖向弧垂增大。最大弧垂还需与覆冰无风工况比较。'
    }
  };

  const STATE_SOLVER = {
    E: 65000,
    alpha: 20.5e-6,
    l: 150,
    area: 425.24,
    ratedBreakingForce: 103670, // N, reference JL/G1A-400/35
    tm: 15,
    gm: 0.031,
    sigmam: 62.5,
    presets: STATE_PRESETS,
    order: ['cold', 'avg', 'wind', 'ice', 'hot'],
    solve(presetId) {
      const p = STATE_PRESETS[presetId] || STATE_PRESETS.avg;
      const { E, alpha, l, tm, gm, sigmam } = this;
      const refLoad = (E * gm * gm * l * l) / (24 * sigmam * sigmam);
      const A = sigmam - refLoad - alpha * E * (p.temp - tm);
      const B = (E * p.g * p.g * l * l) / 24;
      let sigma = Math.max(A, 15) + Math.cbrt(B);
      for (let i = 0; i < 24; i++) {
        const f = sigma * sigma * sigma - A * sigma * sigma - B;
        const df = 3 * sigma * sigma - 2 * A * sigma;
        const next = sigma - f / df;
        if (Math.abs(next - sigma) < 1e-9) {
          sigma = next;
          break;
        }
        sigma = Math.max(1, next);
      }
      const residual = Math.abs(sigma * sigma * sigma - A * sigma * sigma - B);
      const sag = (p.g * l * l) / (8 * sigma);
      return {
        ...p,
        A,
        B,
        sigma,
        sag,
        verticalSag: sag * (p.windSpeed ? gm / p.g : 1),
        transverseSag: p.windSpeed ? sag * Math.sqrt(1 - (gm / p.g) ** 2) : 0,
        residual
      };
    }
  };
  window.STATE_SOLVER = STATE_SOLVER;

  window.COURSE_META = {
    title: '架空输电线路设计',
    university: '三峡大学',
    instructors: '唐波、孟遂民、黄力、陈彬、袁发庭',
    platform: '国家高等教育智慧教育平台（学堂在线）',
    url: 'https://higher.smartedu.cn/course/687eb93616c43a09c0e590b7',
    chaptersCount: 12,
    sectionsCount: 73
  };

  window.SOURCES = [
    {
      group: 'standard', groupLabel: '标准与系统课程',
      title: 'JL/G1A-400/35 的绞线结构和计算截面',
      org: '大同市生态环境局公示 · 工程环评导线参数表',
      lessons: ['ch03', 'ch05'],
      note: '对照 48 股铝丝和 7 股钢丝的股径、总截面与外径。剖面展品放大横截面、错开各层切口；绞距用于辨认绞向。第 5 章的档距、初始应力及气象组合为课堂取值。',
      url: 'https://sthjj.dt.gov.cn/dtssthjjz/gsl/202605/a231831b9ed34f16982a4b55dc5f873a/files/878c97669d4748c88083880048b6204a.pdf'
    },
    {
      group: 'standard', groupLabel: '标准与系统课程',
      title: '架空线路的动力荷载与振动',
      org: 'CIGRE · ELECTRA 技术报告摘要',
      lessons: ['ch08', 'ch09'],
      note: '按激励方式、运动尺度和影响部位区分微风振动、舞动及次档距振荡。',
      url: 'https://electra.cigre.org/311-august-2020/technical-brochures/dynamic-loading-effects-on-overhead-lines-impact-on-structures.html'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '福州连江、马祖外海风电 220 kV 送出工程 · 图 A-2',
      org: '福州市生态环境局公示 · 环境影响报告表',
      lessons: ['ch01', 'ch04', 'ch10', 'ch11'],
      note: '原环评第 131 页图 A-2 的 220KE22D-ZMC3A 塔型，两边相距中心各 9.7 m，中相比边相高 8.2 m。第 1 章也采用表 A-6 的四分裂导线，子导线半径 13.4 mm，分裂间距 400 mm。原环评附件现已无法直接下载，链接指向项目审批公告。',
      url: 'https://www.fuzhou.gov.cn/zgfzzt/shbj/xxgk/ztzl/sgszl/202602/t20260211_5284560.htm'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '220 kV 猫头型塔的塔窗和中相悬挂 · 图 2、图 3',
      org: '国网湖南省电力有限公司等 · CN114815885B 附图',
      lessons: ['ch01'],
      note: '对照附图观察曲臂从塔身向外展开、在中相悬挂区域留出塔窗的构造。课堂模型借鉴这个轮廓，风偏带电端的位置由模型中的上挂点、串长及示例摆角确定。',
      url: 'https://patentimages.storage.googleapis.com/81/6f/e8/426ef4577282ba/CN114815885B.pdf#page=15'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '衡阳西变电站 220 kV 送出工程 · 表 8-6 及塔型图',
      org: '衡阳市生态环境局公示 · 中南电力设计院编制',
      lessons: ['ch01', 'ch10'],
      note: '220-HA31S-ZC2 双回直线塔的上、中、下层相位距线路中心分别为 4.90、6.25、5.00 m。地线支架外端距塔轴 6.25 m。模型采用图表的横向偏距及层间高差，绝对高度和相序按本课示例展示。',
      url: 'https://www.hengyang.gov.cn/xxgk/zdlyxxgk/zdmsxx/hjbh/20221116/i2848802.html'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '常衡线路工程 · 表 8-8 导线坐标与分裂配置',
      org: '衡阳市生态环境局公示 · 三峡能源常宁光伏发电项目',
      lessons: ['ch01','ch10'],
      note: '第 83 页把同型号双回塔列为预测算例。双分裂间距 500 mm，子导线外径 33.8 mm，上、中层分别高出下层 13.0 和 6.2 m。第 1 章按这组数值画出受检导线。',
      url: 'https://sthjj.hengyang.gov.cn/DFS/network/gsgg/i3637341/17449667909818ebyiz.pdf'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '干字型耐张塔与跳线布置 · CN105155908A 附图',
      org: '国核电力规划设计研究院等 · 设计说明及附图',
      lessons: ['ch01', 'ch06', 'ch07'],
      note: '第 1 章采用 220 kV 实施例 1、图 2 的连接关系。中相及内角侧边相分别由两支 I 型串支承上绕跳线，外角侧边相用 V 型串支承下跳线。附图未标注的支架尺寸、串长、线长和线路转角均为课堂设定。',
      url: 'https://patents.google.com/patent/CN105155908A/zh'
    },
    {
      group: 'tower', groupLabel: '工程塔型图',
      title: '冀北承德蓝旗 220 kV 输变电工程 · 专项评价图 4-5、表 4-3',
      org: '承德市生态环境局公示 · 单回耐张塔工程对照',
      lessons: ['ch01'],
      note: '该工程算例的中相导线比两边相高 6.00 m，两个边相分别距塔轴 6.60 m。用图 4-5 对照课堂重冰区示例，可看出同是 220 kV 单回耐张塔，三相排列仍会随工程方案改变。',
      url: 'https://shj.chengde.gov.cn/module/download/downfile.jsp?classid=0&filename=521d5544d24b473fbbf9324e55453796.pdf'
    },
    {
      group: 'standard',
      groupLabel: '标准与系统课程',
      title: '三峡大学《架空输电线路设计》（全 12 章 73 节）',
      org: '国家高等教育智慧教育平台 · 唐波/孟遂民团队',
      lessons: ['ch01','ch02','ch03','ch04','ch05','ch06','ch07','ch08','ch09','ch10','ch11','ch12'],
      note: '本站课程骨架完全依该国家级一流课程大纲组织：涵盖基本知识、气象条件、比载、均布/非均布计算、状态方程、连续档、断线张力、振动防舞、初设/施工图定位及数字化三维设计。',
      url: 'https://higher.smartedu.cn/course/687eb93616c43a09c0e590b7'
    },
    {
      group: 'standard',
      groupLabel: '标准与系统课程',
      title: 'GB 50545—2010《110kV～750kV架空输电线路设计规范》',
      org: '工程建设标准电子书库（现行）',
      lessons: ['ch01', 'ch02', 'ch03', 'ch04', 'ch05', 'ch06', 'ch08', 'ch10', 'ch11'],
      note: '对照第 4 章气象、第 5 章导地线、第 7 章绝缘配合与防雷、第 10 章杆塔荷载和第 13 章对地及交叉跨越距离。',
      url: 'https://ebook.chinabuilding.com.cn/zbooklib/book/detail/show?SiteID=1&bookID=57627'
    },
    {
      group: 'standard',
      groupLabel: '标准与系统课程',
      title: 'DL/T 741—2019《架空输电线路运行规程》',
      org: '国家标准与行业标准信息平台',
      lessons: ['ch09', 'ch12'],
      note: '运行维护、树障净空与防振锤/绝缘子缺陷判读依据。',
      url: 'https://std.samr.gov.cn/hb/search/stdHBDetailed?id=AC7E22E625E1A201E05397BE0A0A53F2'
    },
    {
      group: 'standard',
      groupLabel: '标准与系统课程',
      title: 'DL/T 1482—2023《架空输电线路无人机巡检作业技术导则》',
      org: '行业标准信息平台（代替 2015 版）',
      lessons: ['ch12'],
      note: '第 12 章无人机智能巡检与点云建模取证技术依据。',
      url: 'https://std.samr.gov.cn/hb/search/stdHBDetailed?id=2E1288291A9F0971E06397BE0A0ABFD2'
    },
    {
      group: 'standard',
      groupLabel: '标准与系统课程',
      title: 'DL/T 2801.1—2024《污秽条件下使用的高压绝缘子选用导则 第1部分：交流系统》',
      org: '行业标准信息平台',
      lessons: ['ch01', 'ch10'],
      note: '绝缘子伞裙结构、污秽区划分与爬电比距选用参考。',
      url: 'https://std.samr.gov.cn/hb/search/stdHBDetailed?id=2FA2BA0490EB89C3E06397BE0A0A088A'
    },
    {
      group: 'sgcc',
      groupLabel: '国家电网及公开教程',
      title: '《啵啵公开课④丨电力线路上，都有哪些秘密武器？》',
      org: '国网四川电力 / 四川经济网',
      lessons: ['ch01'],
      note: '配合第 1 章认识绝缘子、防振锤、间隔棒与均压环等塔上常用金具。',
      url: 'https://www.scjjrb.com/2023/11/01/99381898.html'
    },
    {
      group: 'sgcc',
      groupLabel: '国家电网及公开教程',
      title: '《输电导线是怎么被架到高高的铁塔上的呢？》',
      org: '电网头条（国家电网官方澎湃号）',
      lessons: ['ch06', 'ch12'],
      note: '第 6 章滑轮夹连续档、过牵引及第 12 章“线长计算与张力放线工艺革新”核心实景参考。',
      url: 'https://m.thepaper.cn/newsDetail_forward_18476331'
    },
    {
      group: 'sgcc',
      groupLabel: '国家电网及公开教程',
      title: '《以科技创新提升线路抗冰防舞能力》',
      org: '国网电力工程研究院',
      lessons: ['ch02', 'ch09'],
      note: '第 9 章 9.6 节覆冰舞动与双摆防舞器/相间间隔棒防舞措施参考。',
      url: 'https://cpnn.com.cn/news/baogao2023/202502/t20250210_1771373_wap.html'
    },
    {
      group: 'sgcc',
      groupLabel: '国家电网及公开教程',
      title: '《降低架空输电线路防振锤滑移率的研究》',
      org: '国网浙江湖州供电公司',
      lessons: ['ch09', 'ch12'],
      note: '第 9 章微风振动防振设计安装距及第 12 章巡检缺陷对照。',
      url: 'https://zjdl.cbpt.cnki.net/portal/journal/portal/client/paper/ZJDL_bfe4fcad-3c29-47ba-937c-6c2943601110'
    },
    {
      group: 'csg',
      groupLabel: '南方电网与工程案例',
      title: '南网超高压贵阳局防冰抗冰数据应用案例',
      org: '南方电网 / 国家数据局发布（PDF）',
      lessons: ['ch02', 'ch09'],
      note: '气象参数、拉力在线监测与覆冰图像融合分析案例。',
      url: 'https://www.nda.gov.cn/sjj/zhuanti/ztsjysx/sjysal/0303/ff808081-9b5e8657-019c-b2f08cfb-08c6.pdf'
    },
    {
      group: 'csg',
      groupLabel: '南方电网与工程案例',
      title: '李立浧院士《开讲啦》· 西电东送与昆柳龙工程',
      org: '央视网 / 南方电网',
      lessons: ['ch01', 'ch10'],
      note: '特高压直流与交流通道设计背景拓展。',
      url: 'https://tv.cctv.com/2022/03/12/VIDEkWjrR3xVxpq96UHDcIyp220312.shtml'
    }
  ];

  const TOPICS = [
    { id: 'all', label: '全部章节', count: 12 },
    { id: 'foundation', label: '基础与气象', count: 3 },
    { id: 'mechanics', label: '架空线力学', count: 5 },
    { id: 'design', label: '防振与设计', count: 4 }
  ];

  const LESSONS = {
    ch01: {
      id: 'ch01',
      order: 1,
      modelNote: '第 1 章塔窗量尺取子导线外缘到塔材投影的距离。线束的尺寸来自工程参数，钢材节点、串和金具采用教学构造。',
      fieldLesson: {
        title: '为什么远距离送电要升高电压？',
        explanation: '沿塔辨认三个相位。对平衡三相交流，输送的有功功率 P = √3 UI cosφ，其中 U 是线电压。给定功率和功率因数，提高电压可减小电流，也就减少导线发热。',
        question: '同一条线若把电压提高一倍，每相电阻不变，电阻损耗变为多少？',
        answer: '电流变为一半，三相电阻损耗 3I²R 变为四分之一。实际选电压还要计入绝缘、设备和走廊成本。'
      },
      badge: '第一章 · 1.1–1.5',
      title: '架空输电线路基本知识',
      shortTitle: '基本知识',
      question: '同一相导线经过直线塔和耐张塔时，张力怎样传给塔身，电流怎样通过塔位？',
      mode: 'explore',
      modeLabel: '探索图鉴',
      topic: 'foundation',
      topicBg: '#e3dcc8',
      icon: 'insulator',
      sections: [
        '1.1 概述',
        '1.2 架空线',
        '1.3 绝缘子和绝缘子串',
        '1.4 常用金具',
        '1.5 杆塔、基础与接地装置'
      ],
      defaultCamera: { az: 68, el: 12, dist: 110, target: [0, 24, 0] },
      why: '在直线塔上，导线连续穿过悬垂线夹。切到耐张塔，可以看到同一相的两段导线分别锚固，跨接两端的跳线为电流提供通路。两种塔都由绝缘子隔开带电导线和接地塔身。',
      tips: [
        '先沿线路方向看猫头塔的三个相位，再转到侧面，顺着一根子导线观察它怎样穿过悬垂线夹。',
        '选「耐张串/跳线」切换到干字型耐张塔。橙色标出一条传力路径，绿色标出同相导电路径。动画中的移动方向用于辨认连接顺序。',
        '出处中的工程塔型图可用于核对挂点布置。杆件截面、节点连接、绝缘子和金具经过简化，实际尺寸和配置以具体工程图纸为准。'
      ],
      items: [
        {
          id: 'overview-tower',
          name: '单回猫头型直线塔（1.1 / 1.5）',
          shortName: '直线塔全貌',
          role: '1.1 概述 · 1.5 杆塔',
          verdict: 'kit',
          verdictText: '支撑导地线 · 保持对地与相间安全距离',
          summary: '沿线路看，塔窗内悬挂中相，两侧横担各悬挂一个边相，三相呈三角形。横担和塔身由角钢组成空间桁架，荷载经塔腿传至四处基础。点「耐张串/跳线」可对照另一基塔。',
          lookalike: { targetId: 'clearance-circle', label: '正视塔窗，检查中相间隙圆' },
          features: [
            { label: '边相挂在塔窗外的横担上', detail: '顺着横担向内看，塔窗上方还有中相挂点。中相导线沿线路方向穿过塔窗。' },
            { label: '主材与斜材组成三角形节间', detail: '沿节点向下，可以从塔身追到塔腿，再追到基础。' }
          ]
        },
        {
          id: 'clearance-circle',
          name: '猫头塔中相间隙圆',
          shortName: '中相间隙圆',
          role: '塔窗 · 对塔空气间隙',
          verdict: 'kit',
          verdictText: '220 kV · 海拔不超过 1000 m',
          camera: { az: 90, el: 0, dist: 29, target: [0, 38, 0] },
          summary: '沿线路方向正视塔窗。绿虚弧标出中相线束中心的摆动轨迹。橙圆圈出风偏侧所选子导线需要留出的空间，蓝线量出它的外缘到最近塔材投影的净距。',
          why: '每个电压工况都要配用相应气象条件下的串偏角。风偏决定带电端移到哪里，电压工况和海拔决定带电表面向外至少需要留多少空气间隙。本例用三个假定摆角演示这一读图方法。',
          question: '串的上挂点保持不动，为什么换一种电压工况，间隙圆的圆心和半径都可能改变？',
          tips: [
            '先找固定的上挂点，再找风偏后橙圆的圆心。四根子导线中，图上标出了风偏侧距离塔材投影较近的那根。',
            '切换同一工况的左右风向。这个塔头左右对称，两次量出的子导线投影净距应相同。',
            '实塔还要检查均压环、线夹、前后塔面处的导线弧垂和突出塔材。若因塔高或海拔增加绝缘子片数，雷电过电压间隙也要相应增大。带电作业间隙另按作业工况校验。'
          ],
          features: [
            { label: '中相悬垂串的转动中心', detail: '上挂点固定。切换左右风偏，观察串下端与整组子导线如何绕上挂点移动。' },
            { label: '从子导线外缘量到塔材投影', detail: '间隙圆随带电点移动。实际工程还需分别校核均压环、线夹、导线小弧垂和突出塔材的三维净距。' }
          ],
          lookalike: { targetId: 'overview-tower', label: '回到单回猫头塔全貌' }
        },
        {
          id: 'drum-gap', name: '双回鼓型直线塔 · 风偏后的导线对塔净距', shortName: '鼓型塔风偏',
          role: '悬垂串 · 三维空气间隙', verdict: 'kit', verdictText: '220-HA31S-ZC2 双回直线塔',
          camera: { az: 65, el: 9, dist: 35 },
          summary: '先看静风时的六个挂点。每侧从上到下距塔轴 4.90、6.25、5.00 m，中层横担最宽。选定一层后向塔身偏转，观察该侧两根子导线中哪一根先接近接地钢材。',
          why: '上挂点固定，悬垂串带动联板和线夹偏移。量距时要把前、后两面塔材和塔旁导线都放在三维空间中比较，控制位置可能落在挂点所在横截面以外。',
          features: [
            {label:'起点 · 子导线外缘',detail:'橙点落在所选相的子导线表面。比较两根子导线在塔前、塔后各 22 m 内的表面，取距离最小的一对点。'},
            {label:'终点 · 最近的接地塔材',detail:'蓝点落在模型的角钢、节点板或螺栓表面。旋转模型，可沿蓝线从带电侧看到接地侧。'}
          ],
          lookalike: {targetId:'jumper-gap',label:'对比耐张塔下跳线怎样量'}
        },
        {
          id: 'jumper-gap', name: '重冰区干字型耐张塔 · 下跳线风偏净距', shortName: '跳线风偏',
          role: '引流连接 · 三维空气间隙', verdict: 'kit', verdictText: '220 kV · 内角侧为高边坡的布置',
          camera: { az: 38, el: 9, dist: 35 },
          summary: '顺着两档导线找到前后耐张线夹。中相和内角侧边相各自上绕，由地线横担两侧跳线架上的 I 型串支承。外角侧边相从导线横担下方绕过，V 型串托住跳线中部。蓝线量这一整条下跳线的对塔净距。',
          why: '两侧耐张串分别锚固主导线。跳线连接同相两端的引流端，承受自重和风、冰荷载。V 型串约束中间支点，两段自由线仍可摆动。对照课程出处中承德蓝旗工程图 4-5：该工程采用三角排列，中相导线高出两边相 6.00 m；本模型采用重冰区设计附图 2，三个耐张挂点等高。',
          features: [
            {label:'起点 · 下跳线外缘',detail:'从一侧线夹引流端沿下跳线追到另一端。橙点标出所选量测范围内与接地钢材最近的带电线面。'},
            {label:'终点 · 最近的接地塔材',detail:'蓝点落在同一对最近表面中的接地侧。看它落在哪块塔材上，再比较橙点是否恰好位于跳线最低处。'}
          ],
          lookalike: {targetId:'tension',label:'看耐张串锚固和同相电流通路'}
        },
        {
          id: 'conductor',
          name: '铝合金芯铝绞线与四分裂导线（1.2）',
          shortName: '架空导线',
          role: '1.2 架空线',
          verdict: 'safe',
          verdictText: '四根子导线同属一相',
          camera: { az: 32, el: 13, dist: 24 },
          summary: '本例每相采用四根 JL/LHA1-210/220 铝合金芯铝绞线。沿线路看，四根子导线排成正方形，相邻中心相距 400 mm，每根外径 26.8 mm。在塔位，每根子导线各有悬垂线夹支承。',
          lookalike: { targetId: 'shield', label: '对比 1.2 架空地线与 OPGW' },
          features: [
            { label: '沿同一相辨认四根子导线', detail: '四根子导线共同输送一相电流。采用分裂布置可以降低导线表面的电场强度。' },
            { label: '沿线夹追到相邻档', detail: '导线在悬垂支撑处保持连续，线夹承担支撑和传力作用。' }
          ]
        },
        {
          id: 'shield',
          name: '架空地线与 OPGW（1.2）',
          shortName: '架空地线',
          role: '1.2 避雷与通信',
          verdict: 'kit',
          verdictText: '地线位于相导线上方',
          camera: { az: 63, el: 12, dist: 33 },
          summary: '本例两根架空地线通过金具与塔顶地线支架连接，用于屏蔽雷击。采用光纤复合架空地线（OPGW）时，还可利用内置光纤通信。判断哪根是 OPGW 需结合工程标识或图纸。',
          lookalike: { targetId: 'conductor', label: '对比带电相导线' },
          features: [
            { label: '辨认塔顶的地线挂点', detail: '与下方成串的相导线绝缘子比较，注意本例地线金具的连接方式。' },
            { label: '沿架空地线向档内观察', detail: 'OPGW 与普通架空地线都可以承担屏蔽作用，OPGW 内部另有光纤单元。' }
          ]
        },
        {
          id: 'suspension',
          name: '悬垂绝缘子串（1.3）',
          shortName: '悬垂串',
          role: '1.3 绝缘子串',
          verdict: 'safe',
          verdictText: '垂直悬吊 · 主要承受垂直荷载',
          camera: { az: 55, el: 12, dist: 17 },
          summary: '盘形悬式绝缘子串上端连接横担，下端通过金具支承导线。在两侧纵向荷载平衡且无横风时，I 形悬垂串近似铅垂。横风可使串横向偏摆，两侧张力差可使串沿线路偏斜。',
          lookalike: { targetId: 'tension', label: '对比 1.3 耐张绝缘子串' },
          features: [
            { label: '沿伞裙表面辨认爬电路径', detail: '上下金具之间的沿面距离与空气间隙分别校核。图中伞裙用于识别串体，实际片数由绝缘设计确定。' },
            { label: '从上端金具追到横担挂点', detail: '悬垂串把导线自重、风荷载和纵向不平衡力传给挂点。' }
          ]
        },
        {
          id: 'tension',
          name: '耐张绝缘子串与跳线（1.3）',
          shortName: '耐张串/跳线',
          role: '1.3 耐张锚固',
          verdict: 'caution',
          verdictText: '耐张串沿档端受拉 · 跳线跨接同相',
          camera: { az: 58, el: 13, dist: 55, target: [0,33,1] },
          summary: '现在观察单回干字型耐张塔的边相。塔前、塔后两段导线各由耐张线夹和耐张串锚固。沿一侧线夹的引流连接向下，再顺着跳线绕到另一侧，就能追出同一相的电流通路。',
          lookalike: { targetId: 'jumper-gap', label: '查看外角侧下跳线的风偏净距' },
          features: [
            { label: '耐张串沿档端拉力方向布置', detail: '主导线张力经耐张线夹、连接金具和绝缘子串传给塔上的挂点。' },
            { label: '外角侧下跳线经过 V 型串下端', detail: '两个上挂点都固定在导线横担。沿 V 字的两肢向下找同一只线夹，再从线夹往两边追到两档导线的引流端。' },
            { label: '中相上绕至外角侧跳线架', detail: '先找塔身前后的中相耐张挂点。中相跳线绕向外角侧，在上层跳线架下穿过前后两支 I 型串的线夹。' },
            { label: '内角侧边相上绕至另一副跳线架', detail: '本例高边坡位于内角侧，这一边相用两支 I 型串托起跳线。它与中相使用不同的跳线架。模型取线路转角 16° 以便辨认内外角。' }
          ]
        },
        {
          id: 'damper',
          name: '防振锤与间隔棒（1.4）',
          shortName: '防振锤/间隔棒',
          role: '1.4 保护金具',
          verdict: 'danger',
          verdictText: '防振锤在线夹旁 · 间隔棒在档中',
          camera: { az: 32, el: 12, dist: 24 },
          summary: '防振锤夹在单根子导线上，利用锤头和钢绞线的运动耗散微风振动能量。沿导线往档内看，四分裂间隔棒连接同一相的四根子导线，维持分裂间距。',
          lookalike: { targetId: 'clamp-grading', label: '查看 1.4 线夹与均压环' },
          features: [
            { label: '找到防振锤的线夹和两个锤头', detail: '线夹握住子导线，锤头悬在导线下方。' },
            { label: '沿导线找到四分裂间隔棒', detail: '四角的夹头各握住一根子导线。阻尼型间隔棒还可耗散振动能量。' }
          ]
        },
        {
          id: 'clamp-grading',
          name: '线夹与均压环（1.4）',
          shortName: '线夹/均压环',
          role: '1.4 连接与防护金具',
          verdict: 'caution',
          verdictText: '线夹握持传力 · 均压环均匀电场',
          camera: { az: 53, el: 12, dist: 15 },
          summary: '悬垂/耐张线夹直接握持导线并挂接球头挂环等连接金具；均压环套在绝缘子串高压端，分散端部集中电场，抑制电晕和表面老化。',
          lookalike: { targetId: 'damper', label: '对比 1.4 防振锤与间隔棒' },
          features: [
            { label: '船形线夹支承子导线', detail: '观察导线进入和离开线夹的方向，以及线夹与绝缘子串的连接。' },
            { label: '均压环围在串端', detail: '环的平滑轮廓可改善端部电场分布。是否装环以及环的位置取决于所选绝缘配置。' }
          ]
        },
        {
          id: 'foundation-ground',
          name: '混凝土基础与接地装置（1.5）',
          shortName: '基础与接地',
          role: '1.5 基础与接地',
          verdict: 'safe',
          verdictText: '抗倾覆上拔 · 降低工频接地电阻',
          camera: { az: 47, el: 18, dist: 26 },
          summary: '这个视图剥去上方土层，露出四个阶梯式混凝土基础。基础把塔腿荷载传给地基。另一路金属连接从塔腿绕过基础外侧，引至地下水平接地体，使雷电流得以散入土壤。',
          lookalike: { targetId: 'overview-tower', label: '回到 1.1/1.5 杆塔全貌' },
          features: [
            { label: '塔脚与混凝土基础的连接', detail: '塔脚把荷载传给基础。场地地质和塔腿受力共同决定基础的型式及尺寸。' },
            { label: '从塔腿追到地下水平接地体', detail: '图中向外伸出的金属导体与塔腿引下线相连。接地体布置和埋深随土壤条件及工程设计变化。' }
          ]
        }
      ]
    },

    ch02: {
      id: 'ch02',
      order: 2,
      modelNote: '气象动画用不同线形演示升温、覆冰和横风的影响。冰层厚度与风线速度为显示而放大，不能从动画反推现场风速。',
      fieldLesson: {
        title: '30 年一遇的风，可以连续两年出现吗？',
        explanation: '重现期描述年最大值超过某个风速的概率。地形还会改变塔位实际风况，山口和开阔地的迎风条件可能很不一样。',
        question: '假定各年相互独立且分布稳定，30 年内至少超越一次的概率是多少？',
        answer: '年超越概率约 1/30。30 年内至少一次约为 1−(29/30)³⁰，即 64%。上一年出现过，并不会重置计时。'
      },
      badge: '第二章 · 2.1–2.4',
      title: '设计用气象条件',
      shortTitle: '气象条件',
      question: '气温、大风和覆冰不会同时达到极值，设计时如何组合成可计算的工况？',
      mode: 'steps',
      modeLabel: '分步教学',
      topic: 'foundation',
      topicBg: '#d6e7ec',
      icon: 'wind',
      sections: [
        '2.1 主要的气象参数',
        '2.2 气象条件的重现期和最大设计风速的确定',
        '2.3 覆冰厚度的选取',
        '2.4 设计用气象条件的组合'
      ],
      defaultCamera: { az: 30, el: 18, dist: 155, target: [0, 18, 0] },
      phases: [
        {
          id: 'params',
          sectionRef: '2.1 主要的气象参数',
          title: '主要的气象参数',
          shortTitle: '气象参数',
          desc: '架空输电线路暴露在自然环境中，力学计算归结为三大基本气象要素：环境气温 t、风速 v、导线覆冰厚度 b。',
          why: '气温变化通过热胀冷缩直接改变导线长度与应力；风速形成垂直于线路方向的水平风压荷载；覆冰既增大了垂直重力，也增大了迎风受风面积。',
          formula: '气象三要素：气温 t (℃) · 风速 v (m/s) · 覆冰厚度 b (mm，标准密度 0.9 g/cm³)',
          tips: [
            '气象台观测的是自然积冰，工程设计需统一折算为密度 0.9 g/cm³ 的“等效标准圆筒冰厚”。',
            '太阳辐射和载流发热可使导线温度高于气温。校验净空时按跨越对象选取计算线温。'
          ],
          steps: [
            {
              title: '2.1 气温：决定热胀冷缩与导线伸长',
              icon: 'flat',
              duration: 3600,
              sceneState: { weather: 'hot' },
              camera: { az: 24, el: 18, dist: 150, target: [0, 19, 0] },
              callout: { label: '2.1 高温使导线伸长、弧垂增大', anchor: [0, 20, 0] }
            },
            {
              title: '2.1 风速与覆冰：施加水平与垂直外荷载',
              icon: 'wind',
              duration: 3800,
              sceneState: { weather: 'wind' },
              camera: { az: 70, el: 14, dist: 140, target: [0, 21, 3] },
              callout: { label: '2.1 横向风速推动导线偏离铅垂面', anchor: [0, 22, 4.5] }
            }
          ]
        },
        {
          id: 'wind-return',
          sectionRef: '2.2 重现期和最大设计风速',
          title: '重现期与最大设计风速',
          shortTitle: '设计风速',
          desc: '不能把 10 米高的气象站瞬时风速直接拿来算 30 米高的导线！必须按重现期、基准高度和风压不均匀系数进行换算。',
          why: '基本风速按规定重现期、基准高度和平均时距确定。先换算高度处的风速，再计算风压。档距中的风压不均匀系数用于风荷载计算。',
          formula: 'W₀ = v²/1600 kPa（v 以 m/s 计）。v_z/v₁₀ = (z/10)^α，指数 α 由地面粗糙度确定。',
          tips: [
            '随着离地高度 z 增大，地面粗糙度阻滞减弱，导线处的风速大于 10 m 气象观测塔高度的风速。',
            '由于整档 200–400 m 上各点阵风并非同时达到峰值，风荷载计算时还需乘以风压不均匀系数 α（风速越高 α 越小）。'
          ],
          steps: [
            {
              title: '2.2 高度折算：离地越高，设计风速越大',
              icon: 'angle',
              duration: 3800,
              sceneState: { weather: 'windHeight' },
              camera: { az: 64, el: 15, dist: 145, target: [0, 20, 0] },
              callout: { label: '2.2 按导线平均高度折算设计风速', anchor: [-40, 24, 0] }
            },
            {
              title: '2.2 30/50 年重现期与风压不均匀系数 α',
              icon: 'wind',
              duration: 3600,
              sceneState: { weather: 'wind' },
              camera: { az: 26, el: 18, dist: 155, target: [0, 19, 2] },
              callout: { label: '2.2 整档风速分布不均，引入折减系数 α', anchor: [0, 21.5, 4] }
            }
          ]
        },
        {
          id: 'ice-thick',
          sectionRef: '2.3 覆冰厚度的选取',
          title: '覆冰厚度的选取',
          shortTitle: '覆冰厚度',
          desc: '不同地形微气候冰区差异极大：山脊迎风坡、垭口和湖泊水汽通道极易出现超越常规设计的重覆冰。',
          why: '设计覆冰厚度通常根据沿线观测站资料、历史冰害调查及地形特征划分 5 mm、10 mm、15 mm、20 mm 及重冰区等冰区等级，同样要考虑高度增厚与重现期。',
          formula: '标准冰密度 ρ_ice = 0.9 g/cm³ · 常用冰区：5 / 10 / 15 / 20+ mm',
          tips: [
            '同样 10 mm 的雨凇（坚硬透明、密度接近 0.9）与雾凇（疏松发白），雨凇的单位重量和对导线的危险性远高于雾凇。',
            '微地形如分水岭垭口、风道峡谷常出现局地强覆冰。'
          ],
          steps: [
            {
              title: '2.3 等效标准圆筒覆冰模型',
              icon: 'ice',
              duration: 3800,
              sceneState: { weather: 'ice' },
              camera: { az: 24, el: 16, dist: 135, target: [0, 20, 0] },
              callout: { label: '2.3 导线表面包裹标准 0.9 g/cm³ 冰层', anchor: [0, 20.5, 0] }
            },
            {
              title: '2.3 微地形垭口重冰区附加荷载',
              icon: 'hill',
              duration: 3600,
              sceneState: { weather: 'iceHeavy' },
              camera: { az: 38, el: 18, dist: 150, target: [0, 19, 0] },
              callout: { label: '2.3 覆冰使垂直重力与迎风面积同时增大', anchor: [20, 19.5, 0] }
            }
          ]
        },
        {
          id: 'combos',
          sectionRef: '2.4 设计用气象条件的组合',
          title: '设计用气象条件的组合',
          shortTitle: '工况组合',
          desc: '把极值参数拆分成六大经典运行/设计工况组合，避免出现“40℃ 酷暑又同时结 15 mm 厚冰”的物理矛盾。',
          why: '三峡大学教材典型气象组合表包括：最低气温、最高气温、最大风速、设计覆冰、年平均气温、安装工况以及内/外过电压工况，各自对应不同的校核目标。',
          formula: '先按校核目标选工况，再组合气温、风速和冰厚。',
          tips: [
            '最低气温和最大覆冰/最大风共同角逐“最大应力控制条件”；最高气温与覆冰无风共同角逐“最大弧垂”。',
            '下一章（第 3 章）我们将把这些气象组合参数正式转化为力学“比载”。'
          ],
          steps: [
            {
              title: '2.4 最低温 / 年平均 / 安装工况对比',
              icon: 'datum',
              duration: 3800,
              sceneState: { weather: 'cold' },
              camera: { az: 24, el: 16, dist: 145, target: [0, 21, 0] },
              callout: { label: '2.4 最低温(-20℃/-40℃)下导线紧绷、弧垂最小', anchor: [0, 24.5, 0] }
            },
            {
              title: '2.4 最大风 / 覆冰 / 最高温极值工况对比',
              icon: 'alert',
              duration: 4000,
              sceneState: { weather: 'hot' },
              camera: { az: 28, el: 18, dist: 150, target: [0, 19, 0] },
              callout: { label: '2.4 最高温(+40℃)时弧垂最大，考验对地净空', anchor: [0, 19.5, 0] }
            }
          ]
        }
      ]
    },

    ch03: {
      id: 'ch03',
      order: 3,
      modelNote: '剖面保持钢、铝股数和股径比例，各层沿轴向错开以便观察。箭头表示荷载方向及矢量合成关系。',
      fieldLesson: {
        title: '导线型号里的 400/35 能直接相加求应力吗？',
        explanation: '看剖面暴露的各层。示例有 48 股直径 3.22 mm 的铝丝，7 股直径 2.50 mm 的钢丝。计算截面要把各股金属的截面相加，外圆内还含有绞股之间的空隙。',
        question: '若轴向拉力为 42.524 kN，计算截面为 425.24 mm²，平均应力是多少？',
        answer: '42 524 N ÷ 425.24 mm² = 100 MPa。这是整根导线的平均应力，钢股与铝股的实际应力还取决于材料及应变。'
      },
      badge: '第三章 · 3.1–3.3',
      title: '架空线的机械物理特性和比载',
      shortTitle: '特性与比载',
      question: '为什么不直接用“多少公斤”算导线受力，而要引入“比载”这个物理量？',
      mode: 'steps',
      modeLabel: '分步教学',
      topic: 'foundation',
      topicBg: '#ece0c8',
      icon: 'bundle',
      sections: [
        '3.1 架空线的机械物理特性',
        '3.2 架空线的许用应力和安全系数',
        '3.3 架空线的比载'
      ],
      defaultCamera: { az: 34, el: 22, dist: 38, target: [0, 10, 0] },
      phases: [
        {
          id: 'mech-props',
          sectionRef: '3.1 架空线的机械物理特性',
          title: '架空线的机械物理特性',
          shortTitle: '机械特性',
          desc: '剖开一根 LGJ-400/35 钢芯铝绞线：核心是高强镀锌钢绞线，外层绞合多层导电铝股，拥有综合弹性模量 E 与线膨胀系数 α。',
          why: '把应力 σ 统一定义为“单位计算截面积上的拉力”（MPa = N/mm²），使后续所有弧垂和状态方程都能脱离具体粗细规格，通用求解。',
          formula: '计算截面 A = A_铝 + A_钢 · 综合弹性模量 E · 综合线膨胀系数 α',
          tips: [
            '钢芯铝绞线型号 LGJ-400/35 中，400 为标称铝截面，35 为标称钢截面（mm²）。',
            '初伸长可包含绞股就位产生的结构伸长和材料蠕变，受张力、温度和持续时间影响。'
          ],
          steps: [
            {
              title: '3.1 剖开示例导线，数出 7 股钢丝和三层共 48 股铝丝',
              icon: 'bundle',
              duration: 4000,
              sceneState: { focus: 'structure' },
              camera: { az: 46, el: 20, dist: 28, target: [0, 10, 0] },
              callout: { label: '3.1 中心 7 股镀锌钢芯 + 外层多层铝股', anchor: [4, 10, 0] }
            },
            {
              title: '3.1 计算截面 A、弹性模量 E 与热膨胀 α',
              icon: 'ruler',
              duration: 3600,
              sceneState: { focus: 'props' },
              camera: { az: 24, el: 18, dist: 34, target: [0, 10, 0] },
              callout: { label: '3.1 以计算总截面 A 统一定义轴向应力 σ = T / A', anchor: [-2, 10, 0] }
            }
          ]
        },
        {
          id: 'safety',
          sectionRef: '3.2 许用应力和安全系数',
          title: '许用应力和安全系数',
          shortTitle: '许用应力',
          desc: '不能等到导线被拉断才报警！工程上把额定拉断力除以安全系数 K，得到严禁越过的“最大使用应力 [σ]”与“年平均运行应力”。',
          why: 'GB 50545 第 5.0.7 条规定，导、地线弧垂最低点的设计安全系数均不得小于 2.5，地线的设计安全系数不应小于导线。',
          formula: '取规定拉断力 T_p 和计算截面 A，σ_p = T_p/A，弧垂最低点的设计安全系数 K = T_p/T_max。',
          tips: [
            '分别校核最大使用张力与年平均运行张力。后者还要结合线型和防振措施确定。',
            '第 5 章判定控制气象条件，本质就是看哪种工况最先把应力顶到这两个上限。'
          ],
          steps: [
            {
              title: '3.2 拉断力 T_p 与安全系数 K ≥ 2.5',
              icon: 'alert',
              duration: 3800,
              sceneState: { focus: 'tension' },
              camera: { az: 32, el: 20, dist: 36, target: [0, 10, 0] },
              callout: { label: '3.2 轴向拉力 T 不得超过额定拉断力的 1/K', anchor: [0, 10, 0] }
            },
            {
              title: '3.2 最大使用应力与年平均运行应力上限',
              icon: 'check',
              duration: 3600,
              sceneState: { focus: 'limits' },
              camera: { az: 26, el: 22, dist: 38, target: [0, 10, 0] },
              callout: { label: '3.2 最大使用张力与年平均运行张力分别校核', anchor: [0, 11.2, 0] }
            }
          ]
        },
        {
          id: 'loads',
          sectionRef: '3.3 架空线的比载',
          title: '架空线的七种比载与合成',
          shortTitle: '七种比载',
          desc: '把单位长度（1 m）、单位截面（1 mm²）导线受到的重力、冰重和风压称为“比载 g”，单位是 N/(m·mm²)。',
          why: '教材经典的七种比载（g₁–g₇）构成完整的力学荷载拼图：垂直方向叠加自重 g₁ 与冰重 g₂ 得 g₃；水平方向算无冰风压 g₄ 或覆冰风压 g₅；再用勾股定理合成为 g₆、g₇。',
          formula: '垂直 g₃ = g₁ + g₂ · 无冰综合 g₆ = √(g₁² + g₄²) · 覆冰综合 g₇ = √(g₃² + g₅²)',
          tips: [
            '记住比载的物理意义：比载 g 除以应力 σ（g/σ）直接决定曲线弯曲曲率！',
            '在三维矢量箭头里可以看到：无冰时风荷载 g₄ 横向吹，覆冰时总荷载 g₇ 明显斜向下急剧拉长。'
          ],
          steps: [
            {
              title: '3.3 垂直比载：自重 g₁ + 冰重 g₂ = g₃',
              icon: 'sag',
              duration: 3800,
              sceneState: { focus: 'vertical' },
              camera: { az: 22, el: 18, dist: 36, target: [0, 8, 0] },
              callout: { label: '3.3 垂直比载 g₁(橙) + g₂(冰蓝) → g₃', anchor: [0, 6.5, 0] }
            },
            {
              title: '3.3 水平风压 g₄ / g₅ 与矢量合成 g₆ / g₇',
              icon: 'wind',
              duration: 4200,
              sceneState: { focus: 'resultant' },
              camera: { az: 38, el: 18, dist: 38, target: [2, 8, 2] },
              callout: { label: '3.3 合成总比载 g₇ = √(g₃² + g₅²) 沿斜向作用', anchor: [0, 7, 3.5] }
            }
          ]
        }
      ]
    },

    ch04: {
      id: 'ch04',
      order: 4,
      modelNote: '本章的尺与纵断面共用同一组地形和抛物线坐标。切换横风示例时，图中假定横向均布荷载与竖向均布荷载等大，水平张力保持不变。',
      fieldLesson: {
        title: '山肩和档中央，哪一处更靠近导线？',
        explanation: '把弧垂尺的上端对准两悬点的连线，把净空尺的下端对准当地地面。同一个导线点可以同时有两个不同的读数。',
        question: '等高挂点为 30 m。山肩处弧垂 3 m、地面高 8 m；档中央弧垂 4 m、地面高 0 m。哪处净空小？',
        answer: '山肩为 30−3−8 = 19 m，档中央为 26 m。换到不等高工况时，先从斜的挂点连线上读取当地基准高程。'
      },
      badge: '第四章 · 4.1–4.12（实测样章）',
      title: '均布荷载下架空线的计算',
      shortTitle: '弧垂计算',
      question: '导线最低的地方，就是离地面最近的地方吗？悬链线与抛物线公式怎么算？',
      mode: 'steps',
      modeLabel: '分步互动',
      topic: 'mechanics',
      topicBg: '#f3dcc7',
      icon: 'hill',
      sections: [
        '4.1 架空线悬链线方程的积分普遍形式',
        '4.2 等高悬点架空线的悬挂曲线方程',
        '4.3 等高悬点架空线的弧垂、线长和应力',
        '4.4 等高悬点架空线计算举例',
        '4.5 不等高悬点架空线的弧垂、线长和应力',
        '4.6 不等高悬点架空线的计算举例',
        '4.7 架空线计算公式的简化',
        '4.8 架空线的平均高度与平均应力',
        '4.9 均布垂直比载和水平比载共同作用下架空线的计算',
        '4.10 刚性架空线悬挂曲线方程的普遍形式',
        '4.11 刚性架空线的弧垂和弯曲应力',
        '4.12 架空线的抗弯曲刚度'
      ],
      defaultCamera: { az: 24, el: 22, dist: 270, target: [100, 14, -4] },
      phases: [
        {
          id: 'catenary',
          sectionRef: '4.1–4.2 悬链线与等高悬挂曲线',
          title: '悬链线与等高悬挂曲线',
          shortTitle: '悬链线方程',
          desc: '架空线假设为理想柔性索时，在均布自重下自然形成双曲余弦“悬链线”（4.1–4.2）。先在山谷里凭直觉猜猜：哪一处离地面最近？',
          why: '等高悬点下，悬链线最低点位于档距正中央 x = L/2。不少人直觉认为档中央离地最近，但“对地垂直距离”还要减去正下方山坡地面高程，50 m 处山肩抬高了 8 m，净空反而更小！',
          formula: '悬链线以最低点为原点，y = a[cosh(x/a)−1]，a = H/w，w 按实际线长计。本例抛物线的 x 从左挂点起算，w 按水平投影计。',
          tips: [
            '可直接在下方滑尺或 3D 导线测点圆环上左右拖动，实时复算 0–200 m 任意位置。',
            '教学算例参数：220 kV 单回，L = 200 m，等高挂点 30 m，w = 12 N/m，H = 15 000 N。'
          ],
          steps: [
            {
              title: '4.1–4.2 观察 A—B 档悬链线与山谷地形',
              icon: 'hill',
              duration: 3800,
              sagState: { x: 100, terrain: 'ridge', showDatum: false, showRulers: false, view: '3d', unequal: false },
              camera: { az: 24, el: 22, dist: 275, target: [100, 14, -4] },
              callout: { label: '4.2 档中央导线最低，但左侧 50 m 有山肩隆起', anchor: [50, 8, 0] }
            },
            {
              title: '4.2 等高悬点最低点在档中央 (x = 100 m)',
              icon: 'wire',
              duration: 3600,
              sagState: { x: 100, terrain: 'ridge', showDatum: false, showRulers: false, unequal: false },
              camera: { az: 10, el: 16, dist: 245, target: [100, 15, 0] },
              callout: { label: '档中央导线标高 26.0 m', anchor: [100, 26, 0] }
            }
          ]
        },
        {
          id: 'equal-span',
          sectionRef: '4.3–4.4 等高悬点弧垂、线长与算例',
          title: '等高弧垂、线长与算例',
          shortTitle: '弧垂与算例',
          desc: '接通两挂点连线，放下橙绿两把尺：橙尺量弧垂 f(x)（4.3–4.4），绿尺量对地垂直距离；点顶栏「纵断面」可切换正交工程剖面。',
          why: '在 x = 100 m 处：f(100) = 12×100×100 / 30000 = 4.0 m，导线 26.0 m，对地 26.0 m；而在 x = 50 m 处：f(50) = 3.0 m，导线 27.0 m，山肩地面 8.0 m，对地仅 19.0 m！',
          formula: '等高小弧垂档 f_max = wl²/(8H)，本例为 4.0 m。线长近似为 L ≈ l + 8f_max²/(3l)。',
          tips: [
            '记住 4.4 算例关键复算点：100 m 处（4.0 m / 26.0 m）与 50 m 处（3.0 m / 19.0 m）。',
            '等高悬点线长公式 L ≈ l + 8f²/(3l) 在第 6 章放线和第 12 章线长施工工艺革新中非常核心。'
          ],
          steps: [
            {
              title: '4.3 接通 30 m 等高挂点连线与橙色弧垂尺',
              icon: 'sag',
              duration: 3800,
              sagState: { x: 100, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false },
              camera: { az: 8, el: 14, dist: 215, target: [100, 22, 0] },
              callout: { label: '4.3 档中央弧垂 f_max = 4.0 m', anchor: [100, 28, 0] }
            },
            {
              title: '4.4 算例核对：山肩 50 m 处对地仅 19.0 m',
              icon: 'clearance',
              duration: 4000,
              sagState: { x: 50, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false },
              camera: { az: -16, el: 16, dist: 205, target: [55, 17, 0] },
              callout: { label: '4.4 弧垂 3.0 m，但地面高 8.0 m → 对地 19.0 m', anchor: [50, 17.5, 0] }
            }
          ]
        },
        {
          id: 'unequal-span',
          sectionRef: '4.5–4.6 不等高悬点计算与算例',
          title: '不等高悬点与高差影响',
          shortTitle: '不等高悬点',
          desc: '山地线路两基铁塔挂点往往不在同一高度（高差 h ≠ 0，高差角 β）。此时弧垂仍指“斜连线到导线”，但最低点不再在档中央（4.5–4.6）！',
          why: '本例左、右挂点为 30 m 和 40 m。令抛物线斜率为零，最低点距左塔 37.5 m。若零斜率点落在跨外，实际档内最低处在较低的端点。',
          formula: '本例按水平投影均布荷载 w 计算，f(x) = wx(l−x)/(2H)，最低点距 A 塔 a = l/2 − Hh/(wl)',
          tips: [
            '注意区分“垂直档距最低点”和“斜连线中点最大弧垂点”：斜抛物线在 x = l/2 处竖直弧垂仍是最大，但曲线切线水平的最低点偏往低塔。',
            '切换下方「平地 / 山肩」可对照地形变化时导线曲线不动。'
          ],
          steps: [
            {
              title: '4.5 观察不等高挂点斜连线与高差角 β',
              icon: 'angle',
              duration: 3800,
              sagState: { x: 100, terrain: 'ridge', showDatum: true, showRulers: true, unequal: true },
              camera: { az: 14, el: 16, dist: 235, target: [100, 18, 0] },
              callout: { label: '4.5 B 塔挂点抬高 10 m，连线倾斜成高差角 β', anchor: [200, 40, 0] }
            },
            {
              title: '4.6 最低点向低侧 A 塔偏移 · 切回平地对比',
              icon: 'flat',
              duration: 3800,
              sagState: { x: 100, terrain: 'flat', showDatum: true, showRulers: true, unequal: false },
              camera: { az: 12, el: 18, dist: 245, target: [100, 15, 0] },
              callout: { label: '4.6 等高平地时极大弧垂与最小距离重合于 100 m', anchor: [100, 14, 0] }
            }
          ]
        },
        {
          id: 'simplify-wind',
          sectionRef: '4.7–4.9 公式简化、平均高度与风偏荷载',
          title: '公式简化、平均应力与风偏',
          shortTitle: '简化与风偏',
          desc: '工程常用平抛物线（4.7）简化计算，利用导线平均高度与平均应力（4.8）折算风速和自重变化，并求风偏角 φ 下的斜平面弧垂（4.9）。',
          why: '风偏角取决于同一工况的横向荷载与竖向荷载之比。覆冰同时改变迎风宽度和单位线长重量。',
          formula: '等高挂点、平地、抛物线近似下 y_av = H_悬 − 2f_m/3。无冰 tanφ = g₄/g₁，覆冰 tanφ = g₅/g₃。',
          tips: [
            '在相同档距、水平张力和自重下比较抛物线与悬链线。弧垂相对档距越大，越需要检查小弧垂近似造成的误差。',
            '平地等高档的平均对地高度可以从挂点高度扣除平均下垂量。图中有山肩，求平均离地高度还须扣除当地地面高程。'
          ],
          steps: [
            {
              title: '4.7–4.8 平均高度 y_av = H_悬 − (2/3)f_m',
              icon: 'ruler',
              duration: 3600,
              sagState: { x: 100, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false },
              camera: { az: 6, el: 14, dist: 230, target: [100, 20, 0] },
              callout: { label: '4.8 全档导线对挂点平均下垂 (2/3)f_max', anchor: [100, 27.3, 0] }
            },
            {
              title: '4.9 垂直与水平比载共同作用下的风偏弧垂',
              icon: 'wind',
              duration: 3800,
              sagState: { x: 100, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false, blowout: true },
              camera: { az: 48, el: 16, dist: 225, target: [100, 17, 4] },
              callout: { label: '4.9 导线与弧垂平面共同倾斜风偏角 φ', anchor: [100, 25, 6] }
            }
          ]
        },
        {
          id: 'stiff-quiz',
          sectionRef: '4.10–4.12 刚性架空线弯曲刚度与迁移自测',
          title: '弯曲刚度与换坡迁移自测',
          shortTitle: '刚度与自测',
          desc: '大截面或分裂导线在靠近线夹出口处不再是纯柔性索，须考虑抗弯曲刚度 EI（4.10–4.12）。最后请点击下方按钮完成山肩迁移自测！',
          why: '本例两种山形的线形相同，最大弧垂均在 100 m。山肩由左换到右时，最小净空的位置由 50 m 移到 150 m。',
          formula: '小挠度梁的弯矩与曲率满足 |M| ≈ EI |y″|。线夹出口的局部弯曲还受支承条件影响。',
          tips: [
            '点击下方测量卡片里的「换个山坡考考自己」，在右侧山肩镜像地形上分别标出 ① 最大弧垂 与 ② 最小对地垂直距离。',
            '4.12 抗弯曲刚度的理论也将在第 9 章微风振动线夹出口疲劳分析中直接用到。'
          ],
          steps: [
            {
              title: '4.10–4.12 刚性索弯曲刚度与线夹出口弯矩',
              icon: 'bundle',
              duration: 3600,
              sagState: { x: 50, terrain: 'ridge', showDatum: true, showRulers: true, unequal: false },
              camera: { az: -22, el: 18, dist: 195, target: [30, 22, 0] },
              callout: { label: '4.12 线夹出口附近弯曲刚度产生附加弯矩', anchor: [4, 29.8, 0] }
            },
            {
              title: '迁移考考自己：右侧山肩在哪儿量最小净空？',
              icon: 'quiz',
              duration: 4200,
              sagState: { x: 150, terrain: 'other', showDatum: true, showRulers: false, unequal: false },
              camera: { az: 16, el: 18, dist: 235, target: [130, 16, 0] },
              callout: { label: '点击下方「换个山坡考考自己」作答', anchor: [150, 8, 0] }
            }
          ]
        }
      ]
    },

    ch05: {
      id: 'ch05',
      order: 5,
      modelNote: '主档长 150 m，副档长 45 m。面板对应主档；风工况的串偏角为课堂假定值，导线线形按合成荷载分解计算。',
      fieldLesson: {
        title: '侧面看见的下垂量能代表有风时的全部位移吗？',
        explanation: '在第 5 章切换无风与最大风。档中相对挂点连线的位移既有竖直分量，也有横向分量。比较地面净空用竖向分量，检查侧方障碍还需横向位置。',
        question: '若竖向位移 3 m、横向位移 4 m，合成面内的弧垂是多少？',
        answer: '两分量正交，合成值为 5 m。仅知道 5 m 不能反推出竖向净空，还需要荷载方向和当地地面高程。'
      },
      badge: '第五章 · 5.1–5.10',
      title: '气象条件变化时架空线的计算',
      shortTitle: '气象状态方程',
      question: '气温骤降或突然覆冰时，同一根已经挂好的导线，应力 σ 和弧垂 f 会怎么跳变？',
      mode: 'steps',
      modeLabel: '交互求解',
      topic: 'mechanics',
      topicBg: '#d9e2ea',
      icon: 'ruler',
      sections: [
        '5.1 架空线的状态方程式',
        '5.2 架空线的状态方程式的解法',
        '5.3 控制气象条件和临界档距',
        '5.4 有效临界档距判定和控制气象条件的确定',
        '5.5 控制气象条件的确定举例',
        '5.6 最大弧垂的判定',
        '5.7 应力弧垂曲线和安装曲线',
        '5.8 架空线的初伸长及其处理',
        '5.9 水平档距和垂直档距',
        '5.10 极大档距、允许档距和极限档距'
      ],
      defaultCamera: { az: 26, el: 18, dist: 190, target: [0, 18, 0] },
      phases: [
        {
          id: 'state-eq',
          sectionRef: '5.1–5.2 状态方程式与解法',
          title: '状态方程式与数值解法',
          shortTitle: '状态方程',
          desc: '用同一参考温度下的无应力长度联系前后两种状态，再计入温度变化、张力和弧垂引起的长度变化。这里忽略永久伸长。',
          why: '等高、小弧垂、线弹性近似下，同时计入热伸长、弹性伸长和几何线长。切换工况后，程序用牛顿法求状态方程的正应力根。',
          formula: 'σ_n − E·g_n²·l²/(24σ_n²) = σ_m − E·g_m²·l²/(24σ_m²) − αE(t_n − t_m)',
          tips: [
            '点击下方「最低温 / 年平均 / 最大风 / 覆冰 / 最高温」按钮，观察三维导线弧垂和实时求解读数。',
            '由于 B = E·g_n²·l²/24 > 0，该三次方程在正实轴上恒有唯一正根，牛顿法几步即收敛。'
          ],
          steps: [
            {
              title: '5.1 由线长守恒推导三次状态方程式',
              icon: 'datum',
              duration: 3800,
              sceneState: { weather: 'avg', showSpanBracket: 'none' },
              camera: { az: 24, el: 18, dist: 185, target: [0, 18, 0] },
              callout: { label: '5.1 从已知工况 m 推算任意工况 n 的应力 σ_n', anchor: [0, 21, 0] }
            },
            {
              title: '5.2 牛顿法迭代求根：对比覆冰与低温应力',
              icon: 'ice',
              duration: 4000,
              sceneState: { weather: 'ice', showSpanBracket: 'none' },
              camera: { az: 26, el: 16, dist: 175, target: [0, 17, 0] },
              callout: { label: '5.2 覆冰 g₇ 陡增，应力和弧垂均显著上升', anchor: [0, 18.5, 0] }
            }
          ]
        },
        {
          id: 'critical-span',
          sectionRef: '5.3–5.5 控制气象条件和临界档距',
          title: '控制气象条件与临界档距',
          shortTitle: '临界档距',
          desc: '档距很小时，气温收缩占主导（最低温先到达许用应力）；档距很大时，比载平方项占主导（大风或覆冰先到达许用应力）。分界线就是“临界档距 l_k”（5.3–5.5）。',
          why: '临界档距是两种候选工况恰好同时达到各自许用应力时的交点。只保留有物理意义的正实根，并与其他工况比较。本场景固定为 150 m，切换的是气象，不改变档距。',
          formula: 'l_k = √[ 24·(σ_A − σ_B + αE(t_A − t_B)) / (E·(g_A²/σ_A² − g_B²/σ_B²)) ]',
          tips: [
            '短档距受低温或年平均运行应力控制；中等及以上档距常受设计覆冰或最大风控制。',
            '判定有效临界档距时，必须确保两个有效区间（小于 l_k 和大于 l_k）的判别方向不发生矛盾或倒置。'
          ],
          steps: [
            {
              title: '5.3 短档距由最低温 / 年均温主导控制',
              icon: 'flat',
              duration: 3600,
              sceneState: { weather: 'cold', showSpanBracket: 'none' },
              camera: { az: 24, el: 18, dist: 170, target: [0, 20, 0] },
              callout: { label: '5.3 在本例 150 m 档比较低温与其他工况的应力', anchor: [0, 23, 0] }
            },
            {
              title: '5.4–5.5 长档距跨越临界档距转由覆冰/大风控制',
              icon: 'wind',
              duration: 3800,
              sceneState: { weather: 'wind', showSpanBracket: 'none' },
              camera: { az: 52, el: 16, dist: 175, target: [0, 18, 2] },
              callout: { label: '5.4 切换到风工况看线形；本图档距仍为 150 m', anchor: [0, 20, 3.5] }
            }
          ]
        },
        {
          id: 'max-sag',
          sectionRef: '5.6–5.7 最大弧垂与安装曲线',
          title: '最大弧垂判定与安装曲线',
          shortTitle: '安装曲线',
          desc: '哪个工况产生最大弧垂？在最高气温与覆冰无风之间比较 g/σ（5.6）；随后把不同施工温度下的张力和弧垂画成“安装曲线”（5.7）交给施工队。',
          why: '轻冰区往往由最高气温 +40℃ 产生最大弧垂；中重冰区覆冰自重压低导线，反而可能超过高温弧垂。施工时按现场实时气温查安装曲线紧线，才能确保极端天气不超标。',
          formula: '最大弧垂判据：比较 max(g_高温/σ_高温, g_覆冰/σ_覆冰)',
          tips: [
            '按 GB 50545 第 13.0.1 条，一般垂直距离计算比较规定线温与覆冰无风工况。特定铁路、公路交叉档超过 200 m 时按允许线温验算。',
            '安装曲线一般每隔 10℃（如 -10℃、0℃、10℃、20℃、30℃）绘一条。'
          ],
          steps: [
            {
              title: '5.6 比较最高温与覆冰无风的最大弧垂',
              icon: 'sag',
              duration: 3800,
              sceneState: { weather: 'hot', showSpanBracket: 'none' },
              camera: { az: 16, el: 15, dist: 175, target: [0, 18, 0] },
              callout: { label: '5.6 最高温弧垂明显下垂（可切覆冰比对）', anchor: [0, 18, 0] }
            },
            {
              title: '5.7 按施工气温查安装曲线紧线施工',
              icon: 'ruler',
              duration: 3600,
              sceneState: { weather: 'avg', showSpanBracket: 'none' },
              camera: { az: 26, el: 18, dist: 180, target: [0, 19, 0] },
              callout: { label: '5.7 施工按当时气温紧线至对应安装弧垂', anchor: [0, 21.5, 0] }
            }
          ]
        },
        {
          id: 'creep',
          sectionRef: '5.8 架空线的初伸长及其处理',
          title: '初伸长及其降温法处理',
          shortTitle: '初伸长处理',
          desc: '新架设的多股绞线在首次张紧受力后，股线压实和铝股蠕变会产生永久性的“初伸长”，如果不补偿，投运后弧垂就会悄然变大（5.8）。',
          why: '等效降温法把预计永久伸长换算为温度差，在制定安装曲线时预留弧垂变化量。',
          formula: '降温补偿值由线型、蠕变资料和设计条件确定。安装曲线应注明是否已经计入补偿。',
          tips: [
            '安装时适当预留伸长量，运行后的实际弧垂还受负荷历史、线温和材料蠕变影响。',
            '校核应区分架设初期与长期运行状态，分别选择相应的线长和气象条件。'
          ],
          steps: [
            {
              title: '5.8 新线受力后的不可逆塑性伸长',
              icon: 'bundle',
              duration: 3600,
              sceneState: { weather: 'hot', showSpanBracket: 'none' },
              camera: { az: 24, el: 18, dist: 170, target: [0, 18, 0] },
              callout: { label: '5.8 若不预拉补偿，初伸长会使长期弧垂变大', anchor: [0, 18, 0] }
            },
            {
              title: '5.8 采用“降温法”紧线预留伸长量',
              icon: 'check',
              duration: 3600,
              sceneState: { weather: 'cold', showSpanBracket: 'none' },
              camera: { az: 24, el: 18, dist: 170, target: [0, 20, 0] },
              callout: { label: '5.8 降温法预紧线，使长期运行曲线回落至设计值', anchor: [0, 23, 0] }
            }
          ]
        },
        {
          id: 'span-types',
          sectionRef: '5.9–5.10 水平/垂直档距与极限档距',
          title: '水平/垂直档距与极限档距',
          shortTitle: '各类档距',
          desc: '一基铁塔同时连着前后两档：风荷载按前后档各半的“水平档距 l_h”算；垂直重力按前后最低点之间的“垂直档距 l_v”算（5.9–5.10）！',
          why: '若某基塔处在山谷低洼处，两侧高塔把最低点拉到塔外，该塔的垂直档距 l_v 就会变为负值——导线反而把铁塔往上拔（出现上拔力）！同时杆塔高度与强度还约束了极大/允许/极限档距。',
          formula: '等水平张力 H、竖向均布荷载 w 时，l_h=(l₁+l₂)/2，l_v=l_h−(H/w)(h₁/l₁+h₂/l₂)。hᵢ 取相邻挂点高程减本塔挂点高程。',
          tips: [
            '记住物理图像：铁塔真正“兜住”垂直重量的那一段导线，就是左最低点到右最低点之间的长度，即 l_v。',
            '垂直档距出现负值时，继续检查导线向上的分力与串、金具的向下重量，并复核悬挂方式。'
          ],
          steps: [
            {
              title: '5.9 水平档距 l_h：前后两档各取一半承风',
              icon: 'ruler',
              duration: 3800,
              sceneState: { weather: 'avg', showSpanBracket: 'lh' },
              camera: { az: 28, el: 22, dist: 195, target: [-45, 22, 0] },
              callout: { label: '5.9 水平档距 l_h 决定铁塔承受的总水平风压', anchor: [-75, 26, 0] }
            },
            {
              title: '5.9–5.10 垂直档距 l_v 与极大/允许/极限档距',
              icon: 'clearance',
              duration: 4000,
              sceneState: { weather: 'avg', showSpanBracket: 'lv' },
              camera: { az: 24, el: 20, dist: 195, target: [-25, 20, 0] },
              callout: { label: '5.9 垂直档距 l_v 从左右最低点量取，决定垂直荷载与上拔', anchor: [-20, 21.5, 0] }
            }
          ]
        }
      ]
    },

    ch06: {
      id: 'ch06',
      order: 6,
      modelNote: '连续档的代表档距示例按共同水平张力绘制。滑车与过牵引画面用于辨认装配位置和移动方向。',
      fieldLesson: {
        title: '同一耐张段里，为什么长档垂得更多？',
        explanation: '沿线路找到两个耐张端和中间的悬垂支点。均匀荷载下若用共同水平张力近似，各档仍要用各自的实际档距求弧垂。',
        question: '同线型、等高、单位荷载和水平张力相同，200 m 档与 100 m 档的档中弧垂之比是多少？',
        answer: '按 f = wl²/(8H) 得到 4∶1。代表档距用于求耐张段的状态，把它代入每一档会抹去这个差别。'
      },
      badge: '第六章 · 6.1–6.6',
      title: '连续档架空线的应力和弧垂',
      shortTitle: '连续档计算',
      question: '连续好几基直线塔串成一整个耐张段，各档长短不一，怎么统一求应力和施工架线？',
      mode: 'steps',
      modeLabel: '分步教学',
      topic: 'mechanics',
      topicBg: '#e8dfd1',
      icon: 'pulley',
      sections: [
        '6.1 连续档架空线应力的近似计算——代表档距法',
        '6.2 连续档架空线应力的精确计算',
        '6.3 采用滑轮夹时连续档架空线的有关计算',
        '6.4 连续档架空地线的应力选配',
        '6.5 架空线施工中的过牵引',
        '6.6 架空输电线路的改建'
      ],
      defaultCamera: { az: 24, el: 20, dist: 215, target: [0, 18, 0] },
      phases: [
        {
          id: 'rep-span',
          sectionRef: '6.1 代表档距法近似计算',
          title: '代表档距法近似计算',
          shortTitle: '代表档距',
          desc: '沿一个耐张段观察：两端的导线锚固在耐张塔上，中间由直线塔悬挂。若各档水平应力可近似取相同值，可用代表档距计算整段的应力变化。图中截取三档，段外引线已省略。',
          why: '各档对代表档距的贡献与其档距的立方有关。用代表档距求公共水平应力，再按各档自己的长度求弧垂。',
          formula: '同线型、同工况、近似等高时 l_r = √(Σlᵢ³/Σlᵢ)。大高差或不均匀荷载需要逐档处理。',
          tips: [
            '代表档距只用来求全耐张段统一的水平应力 σ，计算每一档自己的弧垂时仍用该档自己的实际档距 l_i！',
            '在选定观测档量弧垂时，需同时记录当时的导线温度和跨距。不同长度档的弧垂读数不能直接互换。'
          ],
          steps: [
            {
              title: '6.1 三档不等长连续耐张段模型',
              icon: 'hill',
              duration: 3800,
              sceneState: { mode: 'rep' },
              camera: { az: 24, el: 20, dist: 215, target: [0, 18, 0] },
              callout: { label: '6.1 多档共用同一水平应力 σ，等效为代表档距 l_r', anchor: [0, 21, 0] }
            },
            {
              title: '6.1 大档距权重效应：l_r = √(Σl³ / Σl)',
              icon: 'ruler',
              duration: 3600,
              sceneState: { mode: 'repHighlight' },
              camera: { az: 20, el: 18, dist: 195, target: [35, 19, 0] },
              callout: { label: '6.1 大档距对代表档距贡献按立方放大', anchor: [55, 19, 0] }
            }
          ]
        },
        {
          id: 'exact-continuous',
          sectionRef: '6.2 连续档架空线应力的精确计算',
          title: '连续档应力的精确计算',
          shortTitle: '精确计算',
          desc: '相邻档发生不均匀荷载时，串端会移动。求各档应力差要同时满足线长相容与节点平衡。图中摆角为给定示意值，未求解整段非线性平衡。',
          why: '特别在极端大风、断线或覆冰不均匀时，悬垂串偏角明显、恢复分力不可忽略。精确计算逐档联立状态方程与串体偏斜静力平衡。',
          formula: '沿线平面内，理想无重串的静力平衡给出 ΔH = V tanθ。V 是悬点向下的合力，计及串体自重时需另列力矩平衡。',
          tips: [
            '一般运行气象条件下代表档距法误差很小；但在大高差山区和不均匀覆冰档必须做连续档精确校验。'
          ],
          steps: [
            {
              title: '6.2 悬垂串偏移带来微小的档间应力差',
              icon: 'angle',
              duration: 3800,
              sceneState: { mode: 'exactSwing' },
              camera: { az: 36, el: 16, dist: 115, target: [-30, 26, 0] },
              callout: { label: '6.2 两侧张力水平分量不平衡时，悬垂串沿线路偏斜', anchor: [-42, 31.5, 0] }
            }
          ]
        },
        {
          id: 'sheave-ground',
          sectionRef: '6.3–6.4 滑轮夹与地线应力选配',
          title: '滑轮夹放线与地线选配',
          shortTitle: '滑轮与地线',
          desc: '张力放线时导线搭在放线滑车上（6.3），画好安装弧垂紧线后才能在滑车内改夹固定线夹；顶部地线则须按导线应力选配安全系数（6.4）。',
          why: '当滑车悬挂点与最终线夹位置存在垂直或纵向偏差时，从滑车换装线夹会导致各档线长微量重分配，需要滑轮夹专门换算；而地线选配应力通常须保证不小于导线安全系数且满足档中最小线间距离。',
          formula: '一般档距的档中导地线距离 S ≥ 0.012L + 1，S 和 L 均以 m 计，计算条件为 15 ℃、无风、无冰（GB 50545 第 7.0.15 条）。',
          tips: [
            '在山地陡坡使用放线滑车，滑车滚动摩擦力会使相邻两档张力略有衰减（滑车摩阻系数）。',
            '沿同一档比较导线和地线的高程。弧垂差与塔头挂点高差共同决定档中距离。'
          ],
          steps: [
            {
              title: '6.3 挂设放线滑车与滑轮夹连续档张力平衡',
              icon: 'pulley',
              duration: 4000,
              sceneState: { mode: 'sheaves' },
              camera: { az: 32, el: 18, dist: 145, target: [-30, 24, 0] },
              callout: { label: '6.3 导线穿行于放线滑车，紧线后再换装线夹', anchor: [-42, 29.7, 0] }
            },
            {
              title: '6.4 地线应力选配：确保档中导地线安全距离',
              icon: 'shield',
              duration: 3600,
              sceneState: { mode: 'groundWire' },
              camera: { az: 24, el: 16, dist: 175, target: [0, 26, 0] },
              callout: { label: '6.4 比较导、地线的档中高度，校核两者净距', anchor: [0, 41, 0] }
            }
          ]
        },
        {
          id: 'overpull-rebuild',
          sectionRef: '6.5–6.6 施工过牵引与线路改建',
          title: '施工过牵引与线路改建',
          shortTitle: '过牵引与改建',
          desc: '耐张塔地面锚线或高空画印挂串时，常需临时多拉出一段距离才能把挂环扣上横担，这就是“过牵引”（6.5）；旧线增容改造也会改变原有弧垂与荷载（6.6）。',
          why: '其余条件相同时，同样的过牵引量 Δl 作用于较短耐张段，通常会引起较大的附加张力。改建线路升高杆塔或更换大截面导线则需重新校核既有塔强。',
          formula: '过牵引应力增量取决于过牵引长度 Δl 与耐张段长度 Σl 的比值',
          tips: [
            '短耐张段施工极易发生“过牵引超应力”，现场常借用临时延长串或精细手扳葫芦控制。',
            '第 12 章还将拓展「线长计算与张力放线工艺革新」。'
          ],
          steps: [
            {
              title: '6.5 地面锚线 / 高空挂串时的过牵引现象',
              icon: 'board',
              duration: 4000,
              sceneState: { mode: 'overpull' },
              camera: { az: 32, el: 18, dist: 35, target: [94, 30, 0] },
              callout: { label: '6.5 临时多拉 Δl 扣合挂环产生过牵引附加张力', anchor: [97, 31, 0] }
            },
            {
              title: '6.6 线路改建：升高杆塔或换线重新校核',
              icon: 'tower',
              duration: 3600,
              sceneState: { mode: 'rebuild' },
              camera: { az: 24, el: 20, dist: 205, target: [0, 20, 0] },
              callout: { label: '6.6 中间塔加高后，重新校核两侧档的弧垂与塔身受力', anchor: [20, 33, 0] }
            }
          ]
        }
      ]
    }
  };

  window.CURRICULUM = {
    order: ['ch01', 'ch02', 'ch03', 'ch04', 'ch05', 'ch06', 'ch07', 'ch08', 'ch09', 'ch10', 'ch11', 'ch12'],
    aliases: {
      tower: 'ch01',
      sag: 'ch04',
      stringing: 'ch06',
      wind: 'ch09',
      lines: 'ch10',
      inspect: 'ch12'
    },
    topics: TOPICS,
    lessons: LESSONS
  };

  /* Hand-crafted field-manual line-art SVGs */
  window.renderThumbSvg = function renderThumbSvg(kind) {
    const stroke = '#2c4a37';
    const accent = '#e8692b';
    const muted = '#6f6961';
    const icons = {
      hill: `<path d="M5 33L16 17l7 9 6-8 12 15z" fill="#dde4d3" stroke="${stroke}" stroke-width="2"/><path d="M9 13c8 10 20 10 28 0" fill="none" stroke="${accent}" stroke-width="2" stroke-dasharray="3 2"/>`,
      wire: `<path d="M6 14h34" stroke="${muted}" stroke-width="1.4" stroke-dasharray="3 3"/><path d="M6 14c10 13 24 13 34 0" fill="none" stroke="${stroke}" stroke-width="2.4"/><circle cx="23" cy="24" r="3.5" fill="${accent}" stroke="#fff" stroke-width="1.3"/>`,
      ruler: `<path d="M13 8v30M10 8h6M10 38h6" stroke="${stroke}" stroke-width="2"/><path d="M26 10v26M23 10h6M23 36h6" stroke="${accent}" stroke-width="2.2"/><path d="M31 15h6m-6 6h4m-4 6h6m-6 6h4" stroke="${muted}" stroke-width="1.6"/>`,
      datum: `<path d="M8 14h30" stroke="${accent}" stroke-width="2.2" stroke-dasharray="4 3"/><circle cx="8" cy="14" r="2.8" fill="${stroke}"/><circle cx="38" cy="14" r="2.8" fill="${stroke}"/><path d="M8 14c10 14 20 14 30 0" fill="none" stroke="${stroke}" stroke-width="2"/>`,
      sag: `<path d="M8 12h30" stroke="${muted}" stroke-width="1.4" stroke-dasharray="3 2"/><path d="M8 12c10 15 20 15 30 0" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M23 12v11m-3-3 3 3 3-3" stroke="${accent}" stroke-width="2.3"/>`,
      clearance: `<path d="M6 34c9-8 14-8 19-1s10 4 15 1" fill="#dde4d3" stroke="${stroke}" stroke-width="1.8"/><path d="M8 12c10 10 20 10 30 0" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M18 18v11m-3-3 3 3 3-3" stroke="#215d3f" stroke-width="2.3"/>`,
      flat: `<path d="M5 34h36" stroke="${stroke}" stroke-width="2.2"/><path d="M8 12c10 13 20 13 30 0" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M23 22v12" stroke="${accent}" stroke-width="2.2"/>`,
      quiz: `<circle cx="23" cy="23" r="14" fill="#fde1c3" stroke="${accent}" stroke-width="2"/><path d="M19 19a4 4 0 1 1 6 3c-2 1-2 2-2 4" fill="none" stroke="${stroke}" stroke-width="2.2"/><circle cx="23" cy="30" r="1.5" fill="${stroke}"/>`,
      check: `<circle cx="23" cy="23" r="14" fill="#e3ecdc" stroke="#215d3f" stroke-width="2"/><path d="M16 23l5 5 9-10" fill="none" stroke="#215d3f" stroke-width="2.5"/>`,
      tower: `<path d="M17 39l5-30h2l5 30M11 16l12-5 12 5M9 24l14-4 14 4M18 28l10-5m-10 0l10 5" fill="none" stroke="${stroke}" stroke-width="1.9"/>`,
      shield: `<path d="M10 14l13-6 13 6" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="10" cy="14" r="3" fill="${accent}"/><circle cx="36" cy="14" r="3" fill="${accent}"/><path d="M10 14l13 18 13-18" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3 2"/>`,
      angle: `<path d="M10 34l13-22 13 22" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M16 24a12 12 0 0 0 14 0" fill="none" stroke="${accent}" stroke-width="2.2"/>`,
      phase: `<circle cx="12" cy="24" r="4" fill="${accent}"/><circle cx="23" cy="18" r="4" fill="#215d3f"/><circle cx="34" cy="24" r="4" fill="${stroke}"/><path d="M12 24h22" stroke="${muted}" stroke-width="1.3" stroke-dasharray="2 2"/>`,
      bundle: `<path d="M8 18h30M8 28h30" stroke="${stroke}" stroke-width="2.3"/><path d="M23 16v14" stroke="${accent}" stroke-width="2.5"/><circle cx="23" cy="18" r="2.2" fill="${accent}"/><circle cx="23" cy="28" r="2.2" fill="${accent}"/>`,
      spacer: `<rect x="19" y="13" width="8" height="20" rx="4" fill="#fde1c3" stroke="${accent}" stroke-width="2"/><path d="M7 17h32M7 29h32" stroke="${stroke}" stroke-width="2"/>`,
      wind: `<path d="M8 17h20a4 4 0 1 0-4-4M8 25h26a4 4 0 1 1-4 4M11 32h14" fill="none" stroke="${stroke}" stroke-width="2.2"/>`,
      wave: `<path d="M6 23q4-8 8 0t8 0 9 0 9 0" fill="none" stroke="${accent}" stroke-width="2.3"/><path d="M6 23h34" stroke="${muted}" stroke-width="1.2" stroke-dasharray="2 2"/>`,
      alert: `<path d="M23 9L7 36h32z" fill="#fde1c3" stroke="${accent}" stroke-width="2"/><path d="M23 19v8" stroke="${stroke}" stroke-width="2.3"/><circle cx="23" cy="31" r="1.5" fill="${stroke}"/>`,
      damper: `<path d="M8 19h30" stroke="${stroke}" stroke-width="2.2"/><path d="M14 27h18" stroke="${muted}" stroke-width="2"/><circle cx="14" cy="27" r="3.6" fill="${accent}"/><circle cx="32" cy="27" r="3.6" fill="${accent}"/><path d="M23 19v8" stroke="${stroke}" stroke-width="2"/>`,
      ice: `<path d="M8 21h30" stroke="${stroke}" stroke-width="2"/><path d="M12 21c2 9 5 9 7 0 2 11 6 11 8 0 2 8 5 8 7 0" fill="#d6e7ec" stroke="#2c4a37" stroke-width="1.8"/>`,
      gallop: `<path d="M6 26C13 10 19 10 23 23s10 13 17-3" fill="none" stroke="${accent}" stroke-width="2.5"/><path d="M6 23h34" stroke="${muted}" stroke-width="1.2" stroke-dasharray="3 2"/>`,
      jump: `<path d="M8 29c10 4 20 4 30 0" fill="none" stroke="${muted}" stroke-width="1.5" stroke-dasharray="3 2"/><path d="M8 29c10-16 20-16 30 0" fill="none" stroke="${accent}" stroke-width="2.3"/><path d="M23 26V14m-4 4 4-4 4 4" stroke="${stroke}" stroke-width="2"/>`,
      sensor: `<rect x="15" y="13" width="16" height="14" rx="3" fill="#d6e7ec" stroke="${stroke}" stroke-width="2"/><circle cx="23" cy="20" r="3.5" fill="${accent}"/><path d="M23 27v9M16 36h14" stroke="${stroke}" stroke-width="2"/>`,
      pulley: `<circle cx="23" cy="20" r="8" fill="#fde1c3" stroke="${accent}" stroke-width="2"/><circle cx="23" cy="20" r="2.5" fill="${stroke}"/><path d="M8 26l15-14 15 14" fill="none" stroke="${stroke}" stroke-width="2"/>`,
      scaffold: `<path d="M9 36V19h28v17M9 27h28M18 19v17m10-17v17" fill="none" stroke="${stroke}" stroke-width="1.9"/><path d="M6 12c11 4 23 4 34 0" fill="none" stroke="${accent}" stroke-width="2"/>`,
      reel: `<circle cx="16" cy="26" r="9" fill="#e3dcc8" stroke="${stroke}" stroke-width="2"/><circle cx="16" cy="26" r="3" fill="${accent}"/><path d="M16 17h20v14" fill="none" stroke="${accent}" stroke-width="2"/>`,
      drone: `<path d="M12 16l22 14M34 16L12 30" stroke="${stroke}" stroke-width="2"/><circle cx="12" cy="16" r="3.5" fill="#d6e7ec" stroke="${stroke}" stroke-width="1.6"/><circle cx="34" cy="16" r="3.5" fill="#d6e7ec" stroke="${stroke}" stroke-width="1.6"/><circle cx="12" cy="30" r="3.5" fill="#d6e7ec" stroke="${stroke}" stroke-width="1.6"/><circle cx="34" cy="30" r="3.5" fill="#d6e7ec" stroke="${stroke}" stroke-width="1.6"/><rect x="19" y="19" width="8" height="8" rx="2" fill="${accent}"/>`,
      rope: `<path d="M7 22c10 7 22 7 32 0" fill="none" stroke="${stroke}" stroke-width="3" stroke-dasharray="5 3"/><path d="M7 22c10 7 22 7 32 0" fill="none" stroke="${accent}" stroke-width="1.4"/>`,
      board: `<polygon points="14,19 32,16 32,30 14,27" fill="#fde1c3" stroke="${accent}" stroke-width="2"/><path d="M6 23h8M32 19h8M32 27h8" stroke="${stroke}" stroke-width="2"/>`
    };
    return `<svg viewBox="0 0 46 46" aria-hidden="true">${icons[kind] || icons.tower}</svg>`;
  };

  window.renderCoverSvg = function renderCoverSvg(lessonId) {
    const stroke = '#2c4a37';
    const accent = '#e8692b';
    const green = '#215d3f';
    const covers = {
      ch01: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M40 24 H180" stroke="${stroke}" stroke-width="3"/><path d="M70 24 V50" stroke="${green}" stroke-width="4" stroke-dasharray="3 2"/><path d="M120 24 L152 24" stroke="${accent}" stroke-width="4" stroke-dasharray="3 2"/><path d="M24 54 Q70 54 110 40 Q150 66 196 32" fill="none" stroke="${stroke}" stroke-width="2.4"/></svg>`,
      ch02: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M28 24 h46 a8 8 0 1 0-8-8 M36 42 h54 a7 7 0 1 1-7 7" fill="none" stroke="${stroke}" stroke-width="2.2"/><path d="M124 38c6 12 12 12 18 0s12 12 18 0 12 12 18 0" fill="#d6e7ec" stroke="${stroke}" stroke-width="2"/><circle cx="176" cy="20" r="8" fill="#fde1c3" stroke="${accent}" stroke-width="2"/></svg>`,
      ch03: `<svg viewBox="0 0 220 92" aria-hidden="true"><circle cx="64" cy="46" r="24" fill="#d6d8cc" stroke="${stroke}" stroke-width="2"/><circle cx="64" cy="46" r="10" fill="#7d847c" stroke="${stroke}" stroke-width="2"/><path d="M120 46h56M120 46v30M120 46l56 30" stroke="${accent}" stroke-width="2.4"/><circle cx="176" cy="76" r="4" fill="${green}"/></svg>`,
      ch04: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M10 78 L58 46 L94 74 L145 78 L210 66 L210 88 L10 88 Z" fill="#d9e0cc" stroke="${stroke}" stroke-width="1.8"/><path d="M26 24 L26 68 M194 24 L194 68" stroke="${stroke}" stroke-width="2.4"/><line x1="26" y1="28" x2="194" y2="28" stroke="#8d877e" stroke-width="1.4" stroke-dasharray="5 4"/><path d="M26 28 Q110 60 194 28" fill="none" stroke="${stroke}" stroke-width="2.6"/><line x1="60" y1="28" x2="60" y2="41" stroke="${accent}" stroke-width="2.6"/><line x1="60" y1="41" x2="60" y2="47" stroke="${green}" stroke-width="2.6"/></svg>`,
      ch05: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M26 70 Q110 22 194 38" fill="none" stroke="${accent}" stroke-width="2.6"/><path d="M26 22 Q110 66 194 34" fill="none" stroke="${green}" stroke-width="2.2" stroke-dasharray="5 3"/><circle cx="136" cy="42" r="5" fill="${accent}" stroke="#fff" stroke-width="1.5"/></svg>`,
      ch06: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M28 24 V78 M92 24 V78 M148 24 V78 M196 24 V78" stroke="${stroke}" stroke-width="2"/><path d="M28 28 Q60 44 92 28 Q120 40 148 28 Q172 38 196 28" fill="none" stroke="${accent}" stroke-width="2.4"/></svg>`,
      ch07: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M28 22 V78 M192 22 V78" stroke="${stroke}" stroke-width="2.6"/><path d="M28 26 H46 M174 26 H192" stroke="${green}" stroke-width="4" stroke-dasharray="3 2"/><path d="M46 26 L110 56 L174 26" fill="none" stroke="${accent}" stroke-width="2.4"/><circle cx="110" cy="56" r="5" fill="${accent}"/></svg>`,
      ch08: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M98 18 V80 M176 22 V80" stroke="${stroke}" stroke-width="2.4"/><path d="M26 42 L76 66" stroke="${accent}" stroke-width="2.4" stroke-dasharray="4 3"/><path d="M98 28 L112 34 Q144 48 176 28" fill="none" stroke="${green}" stroke-width="2.5"/></svg>`,
      ch09: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M24 38 C64 14, 102 68, 140 24 S186 58, 198 34" fill="none" stroke="${accent}" stroke-width="2.8"/><path d="M24 38 H198" stroke="#8d877e" stroke-width="1.3" stroke-dasharray="4 4"/></svg>`,
      ch10: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M96 84 L106 16 L114 16 L124 84" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M74 34 L110 18 L146 34 M88 46 L132 46" fill="none" stroke="${stroke}" stroke-width="2"/><circle cx="74" cy="46" r="4.5" fill="${accent}"/><circle cx="110" cy="40" r="4.5" fill="${green}"/><circle cx="146" cy="46" r="4.5" fill="#9c3224"/></svg>`,
      ch11: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M10 74 L90 42 L150 58 L210 28" fill="none" stroke="${stroke}" stroke-width="2"/><path d="M68 22 Q132 62 194 14" fill="none" stroke="${accent}" stroke-width="2.5" stroke-dasharray="5 3"/><path d="M68 22 V52 M194 14 V36" stroke="${green}" stroke-width="2.4"/></svg>`,
      ch12: `<svg viewBox="0 0 220 92" aria-hidden="true"><path d="M36 74 L48 18 H58 L70 74" fill="none" stroke="${stroke}" stroke-width="2"/><rect x="132" y="28" width="14" height="10" rx="2" fill="${accent}"/><polygon points="132,38 72,22 72,54" fill="#e8692b28" stroke="${accent}" stroke-width="1.4" stroke-dasharray="4 3"/><path d="M92 70h96" stroke="${green}" stroke-width="2" stroke-dasharray="2 4"/></svg>`
    };
    return covers[lessonId] || covers.ch01;
  };
})();
