export const LABELS = {
  submission: {
    name: 'submission',
    color: '1d76db',
    description: '通过 issue 表单提交的项目投稿',
  },
  needsInfo: {
    name: 'needs-info',
    color: 'fbca04',
    description: '投稿需要作者补充或修正，编辑 issue 即可重试',
  },
  needsVerification: {
    name: 'needs-verification',
    color: 'd4c5f9',
    description: '需要维护者核验提交者身份；核验后添加 accepted 标签',
  },
  published: {
    name: 'published',
    color: '0e8a16',
    description: '条目已收录到公告板',
  },
  accepted: {
    name: 'accepted',
    color: '5319e7',
    description: '维护者已核验身份并人工放行；给投稿 issue 加此标签会再次运行收录流程',
  },
  rightsRequest: {
    name: 'rights-request',
    color: 'b60205',
    description: '权利相关请求，等待维护者处理',
  },
};

export const ALL_LABELS = Object.values(LABELS);
