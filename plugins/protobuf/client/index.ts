import { Protocol } from './Protocol';
import { changePayload } from '../locations';
import Changes from './Changes';
import type {Opt} from '../../../sdk/tool';
export const tools={
  'proto-diff':{
    directory: { section: 'code', position: 52, purpose: '对比 Protobuf 定义或编解码' },
    Report:Changes,
    Document:Protocol,
    reportOptions({mode}:Opt) {
      if (mode!=='encode' && mode!=='decode') return {};
      const encode=mode==='encode';
      return {
        input:'.proto 或 Base64 描述符集',output:encode?'Protobuf Base64':'JSON 消息',
        action:encode?'编码消息':'解码消息',
        hint:'使用自包含的 .proto 或含依赖的 FileDescriptorSet。多个消息需指定全名。',
        secondary:encode?'JSON 消息':'Protobuf Base64', secondaryLanguage:encode?'json':'text',
        extension:encode?'txt':'json', preview:!encode, swap:false,
        sampleOptions:{messageType:'',target:encode?'{"name":"Ada","age":42}':'CgNBZGEQKg=='},
      };
    },
    changeOption: changePayload,
  }
};
