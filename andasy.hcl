# andasy.hcl app configuration file generated for habittracker on Sunday, 08-Mar-26 22:57:13 EET
#
# See https://github.com/quarksgroup/andasy-cli for information about how to use this file.

app_name = "habittracker"

app {

  env = {}

  port = 3000

  primary_region = "kgl"

  compute {
    cpu      = 1
    memory   = 512
    cpu_kind = "shared"
  }

  process {
    name = "habittracker"
  }

}
