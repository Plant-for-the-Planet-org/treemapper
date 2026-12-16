import { migrationRequest } from "./migrationRequest";
import { inviteTemplate } from './inviteTemplate'
import { contactSupportTemplate } from './contactSupport'
import { adminActivityTemplate } from './adminActivity'

export const selectedTempalte=(name)=>{
  if(name==='migrationRequest'){
    return migrationRequest
  }else if(name==='contactSupport'){
    return contactSupportTemplate
  }else if(name==='adminActivity'){
    return adminActivityTemplate
  }else{
    return inviteTemplate
  }
}